//! Camera and screen capture, and frames to pixels.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use livekit::webrtc::desktop_capturer::{DesktopCaptureSourceType, DesktopCapturer, DesktopCapturerOptions};
use livekit::webrtc::native::yuv_helper;
use livekit::webrtc::video_frame::{I420Buffer, VideoBuffer, VideoFrame, VideoRotation};
use livekit::webrtc::video_source::native::NativeVideoSource;
use nokhwa::pixel_format::RgbFormat;
use nokhwa::utils::{CameraFormat, CameraIndex, FrameFormat, RequestedFormat, RequestedFormatType, Resolution};

/// RGBA pixels of a decoded frame.
pub fn to_rgba(buffer: &dyn VideoBuffer) -> (usize, usize, Vec<u8>) {
    let i420 = buffer.to_i420();
    let (w, h) = (i420.width(), i420.height());
    let mut rgba = vec![0; (w * h * 4) as usize];
    let (y, u, v) = i420.data();
    let (sy, su, sv) = i420.strides();
    // libyuv names formats by their 32-bit value: "abgr" is R, G, B, A in memory.
    yuv_helper::i420_to_abgr(y, sy, u, su, v, sv, &mut rgba, w * 4, w as i32, h as i32);
    (w as usize, h as usize, rgba)
}

fn send(source: &NativeVideoSource, buffer: I420Buffer, since: Instant) {
    let mut frame = VideoFrame::new(VideoRotation::VideoRotation0, buffer);
    frame.timestamp_us = since.elapsed().as_micros() as i64;
    source.capture_frame(&frame);
}

/// 720p at 30 fps, as the web app asks for.
pub fn camera(source: NativeVideoSource, on: Arc<AtomicBool>, preview: impl Fn((usize, usize, Vec<u8>)) + Send + 'static) {
    std::thread::spawn(move || {
        let format = CameraFormat::new(Resolution::new(1280, 720), FrameFormat::YUYV, 30);
        let requested = RequestedFormat::new::<RgbFormat>(RequestedFormatType::Closest(format));
        let mut camera = match nokhwa::Camera::new(CameraIndex::Index(0), requested) {
            Ok(camera) => camera,
            Err(e) => return eprintln!("cámara: {e}"),
        };
        if let Err(e) = camera.open_stream() {
            return eprintln!("cámara: {e}");
        }
        let since = Instant::now();
        while on.load(Ordering::Relaxed) {
            let image = match camera.frame().and_then(|f| f.decode_image::<RgbFormat>()) {
                Ok(image) => image,
                Err(e) => return eprintln!("cámara: {e}"),
            };
            let (w, h) = (image.width(), image.height());
            // libyuv's "argb" is B, G, R, A in memory.
            let bgra: Vec<u8> = image.pixels().flat_map(|p| [p[2], p[1], p[0], 255]).collect();
            let mut buffer = I420Buffer::new(w, h);
            let (sy, su, sv) = buffer.strides();
            let (y, u, v) = buffer.data_mut();
            yuv_helper::argb_to_i420(&bgra, w * 4, y, sy, u, su, v, sv, w as i32, h as i32);
            // You see yourself too, as in the web app.
            preview(to_rgba(&buffer));
            send(&source, buffer, since);
        }
    });
}

/// The screen, fitted in `max_width` × `max_height`. On a Mac the system asks which one.
pub fn screen(source: NativeVideoSource, on: Arc<AtomicBool>, max_width: u32, max_height: u32, fps: u32) {
    std::thread::spawn(move || {
        let mut options = DesktopCapturerOptions::new(DesktopCaptureSourceType::Screen);
        options.set_include_cursor(true);
        let Some(mut capturer) = DesktopCapturer::new(options) else {
            return eprintln!("pantalla: no se puede capturar (¿permiso de grabación?)");
        };
        let since = Instant::now();
        // On a Mac the system asks which one; elsewhere, the first screen.
        let chosen = if cfg!(target_os = "macos") { None } else { capturer.get_source_list().into_iter().next() };
        capturer.start_capture(chosen, move |result| {
            let Ok(shot) = result else { return };
            let (w, h) = (shot.width(), shot.height());
            let mut full = I420Buffer::new(w as u32, h as u32);
            let (sy, su, sv) = full.strides();
            let (y, u, v) = full.data_mut();
            yuv_helper::argb_to_i420(shot.data(), shot.stride(), y, sy, u, su, v, sv, w, h);
            let ratio = (max_width as f32 / w as f32).min(max_height as f32 / h as f32).min(1.0);
            let buffer = if ratio < 1.0 {
                // Even sizes, as video encoders need.
                full.scale(((w as f32 * ratio) as i32) & !1, ((h as f32 * ratio) as i32) & !1)
            } else {
                full
            };
            send(&source, buffer, since);
        });
        let every = Duration::from_secs(1) / fps;
        let mut next = Instant::now();
        while on.load(Ordering::Relaxed) {
            capturer.capture_frame();
            next += every;
            std::thread::sleep(next.saturating_duration_since(Instant::now()));
        }
    });
}
