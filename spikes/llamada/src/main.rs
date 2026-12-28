//! R3 of PLAN-RUST.md: a minimal call. Microphone with echo cancellation, camera, screen,
//! up to 15 cameras and a volume per person. A throwaway spike, not the app.
//!
//! LIVEKIT_URL and LIVEKIT_TOKEN say which room. LLAMADA_CAMARA=1 starts with the camera on (falsa: a drawn one),
//! LLAMADA_PANTALLA=text|hd|game|max starts sharing.

mod audio;
mod video;

use std::collections::{BTreeMap, HashMap};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use eframe::egui;
use futures_util::StreamExt;
use livekit::options::{TrackPublishOptions, VideoCodec, VideoEncoding, VideoPreset};
use livekit::prelude::*;
use livekit::publication::LocalTrackPublication;
use livekit::track::VideoQuality;
use livekit::webrtc::audio_frame::AudioFrame;
use livekit::webrtc::audio_source::AudioSourceOptions;
use livekit::webrtc::audio_source::native::NativeAudioSource;
use livekit::webrtc::audio_stream::native::NativeAudioStream;
use livekit::webrtc::video_source::native::NativeVideoSource;
use livekit::webrtc::video_source::{RtcVideoSource, VideoResolution};
use livekit::webrtc::video_stream::native::NativeVideoStream;
use tokio::sync::mpsc;

/// The web app's four screen qualities: name, width, height, fps, bits per second.
const SCREEN: [(&str, u32, u32, u32, u64); 4] = [
    ("text", 2560, 1440, 15, 5_000_000),
    ("hd", 1920, 1080, 30, 5_000_000),
    ("game", 1920, 1080, 60, 9_000_000),
    ("max", 2560, 1440, 60, 15_000_000),
];

/// Your own camera among the pictures: sorts before any track.
const SELF: &str = "!";

struct Picture {
    who: String,
    screen: bool,
    size: (usize, usize),
    pixels: Option<Vec<u8>>,
    frames: u32,
}

#[derive(Default)]
struct Shared {
    /// By track, ordered so tiles don't jump around.
    pictures: Mutex<BTreeMap<String, Picture>>,
    status: Mutex<String>,
}

enum Action {
    Camera(bool),
    Screen(Option<usize>),
}

fn main() -> eframe::Result {
    let url = std::env::var("LIVEKIT_URL").expect("falta LIVEKIT_URL");
    let token = std::env::var("LIVEKIT_TOKEN").expect("falta LIVEKIT_TOKEN");
    let shared = Arc::new(Shared::default());
    let mixer = Arc::new(audio::Mixer::default());
    let (actions, inbox) = mpsc::unbounded_channel();
    let camera = std::env::var("LLAMADA_CAMARA").is_ok_and(|v| v == "1" || v == "falsa");
    let screen = std::env::var("LLAMADA_PANTALLA").ok().and_then(|v| SCREEN.iter().position(|q| q.0 == v));
    if camera {
        if !video::fake() {
            nokhwa::nokhwa_initialize(|_| {});
        }
        let _ = actions.send(Action::Camera(true));
    }
    if screen.is_some() {
        let _ = actions.send(Action::Screen(screen));
    }

    let runtime = tokio::runtime::Runtime::new().expect("tokio");
    let (state, mix) = (shared.clone(), mixer.clone());
    runtime.spawn(async move {
        if let Err(e) = call(url, token, state.clone(), mix, inbox).await {
            eprintln!("{e}");
            *state.status.lock().unwrap() = e.to_string();
        }
    });

    let app = App { shared, mixer, actions, textures: HashMap::new(), camera, screen, quality: screen.unwrap_or(2), report: Instant::now(), started: Instant::now(), photo: std::env::var("LLAMADA_FOTO").ok() };
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default().with_inner_size([1440.0, 900.0]),
        ..Default::default()
    };
    eframe::run_native("Llamada mínima", options, Box::new(|_| Ok(Box::new(app))))
}

/// Subscribes to every microphone, the screens, and the first cameras that fit, in low quality as tiles are small.
fn choose(room: &Room) {
    let participants: BTreeMap<String, RemoteParticipant> =
        room.remote_participants().into_iter().map(|(id, p)| (id.to_string(), p)).collect();
    let publications: Vec<_> = participants.values().flat_map(|p| p.track_publications().into_values()).collect();
    let sharing = publications.iter().any(|p| p.source() == TrackSource::Screenshare);
    let mut cameras = if sharing { 5 } else { 15 };
    for publication in publications {
        let want = match publication.source() {
            TrackSource::Camera if cameras > 0 => {
                cameras -= 1;
                true
            }
            TrackSource::Camera => false,
            _ => true,
        };
        if publication.is_subscribed() != want {
            publication.set_subscribed(want);
        }
        if want && publication.source() == TrackSource::Camera {
            publication.set_video_quality(VideoQuality::Low);
        }
    }
}

async fn call(
    url: String,
    token: String,
    shared: Arc<Shared>,
    mixer: Arc<audio::Mixer>,
    mut actions: mpsc::UnboundedReceiver<Action>,
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let mut options = RoomOptions::default();
    options.auto_subscribe = false;
    options.dynacast = true;
    let (room, mut events) = Room::connect(&url, &token, options).await?;
    let me = room.local_participant();
    *shared.status.lock().unwrap() = format!("En la sala {}", room.name());

    // Microphone and speaker. The devices live on their own thread: their handles can't move between threads.
    let (blocks_in, mut blocks) = mpsc::unbounded_channel::<Vec<i16>>();
    let device_mixer = mixer.clone();
    // LLAMADA_SIN_AUDIO=1 leaves the devices closed, to measure the app at rest.
    let silent = std::env::var_os("LLAMADA_SIN_AUDIO").is_some();
    std::thread::spawn(move || if silent {} else { match audio::start(device_mixer, blocks_in) {
        Ok(_devices) => loop {
            std::thread::park();
        },
        Err(e) => eprintln!("audio: {e}"),
    }});
    let voice = NativeAudioSource::new(AudioSourceOptions::default(), audio::RATE, 1, 100);
    let track = LocalAudioTrack::create_audio_track("microfono", livekit::webrtc::audio_source::RtcAudioSource::Native(voice.clone()));
    me.publish_track(LocalTrack::Audio(track), TrackPublishOptions { source: TrackSource::Microphone, ..Default::default() }).await?;
    let mic_mixer = mixer.clone();
    tokio::spawn(async move {
        while let Some(mut samples) = blocks.recv().await {
            audio::silence_if_muted(&mic_mixer, &mut samples);
            let frame = AudioFrame { samples_per_channel: samples.len() as u32, data: samples.into(), sample_rate: audio::RATE, num_channels: 1 };
            if let Err(e) = voice.capture_frame(&frame).await {
                eprintln!("micrófono: {e:?}");
            }
        }
    });

    let mut camera: Option<(Arc<AtomicBool>, LocalTrackPublication)> = None;
    let mut screen: Option<(Arc<AtomicBool>, LocalTrackPublication)> = None;
    choose(&room);
    loop {
        tokio::select! {
            Some(action) = actions.recv() => {
                let quality_is_camera = matches!(action, Action::Camera(_));
                let (slot, wanted) = match action {
                    Action::Camera(on) => (&mut camera, on.then_some(None)),
                    Action::Screen(quality) => (&mut screen, quality.map(|q| Some(SCREEN[q]))),
                };
                if let Some((on, publication)) = slot.take() {
                    on.store(false, Ordering::Relaxed);
                    me.unpublish_track(&publication.sid()).await?;
                    if quality_is_camera {
                        shared.pictures.lock().unwrap().remove(SELF);
                    }
                }
                let Some(quality) = wanted else { continue };
                let (name, width, height) = quality.map_or(("camara", 1280, 720), |q| ("pantalla", q.1, q.2));
                let source = NativeVideoSource::new(VideoResolution { width, height }, quality.is_some());
                let track = LocalVideoTrack::create_video_track(name, RtcVideoSource::Native(source.clone()));
                let publish = match quality {
                    None => TrackPublishOptions { source: TrackSource::Camera, video_codec: VideoCodec::VP8, simulcast: true, ..Default::default() },
                    Some((_, _, _, fps, bitrate)) => TrackPublishOptions {
                        source: TrackSource::Screenshare,
                        video_codec: VideoCodec::H264,
                        video_encoding: Some(VideoEncoding { max_bitrate: bitrate, max_framerate: fps as f64 }),
                        simulcast: true,
                        simulcast_layers: Some(vec![VideoPreset::new(1280, 720, 1_500_000, fps.min(30) as f64)]),
                        ..Default::default()
                    },
                };
                let publication = me.publish_track(LocalTrack::Video(track), publish).await?;
                let on = Arc::new(AtomicBool::new(true));
                match quality {
                    None => {
                        let (shared, live) = (shared.clone(), on.clone());
                        video::camera(source, on.clone(), move |(w, h, pixels)| {
                            let mut pictures = shared.pictures.lock().unwrap();
                            if !live.load(Ordering::Relaxed) {
                                return;
                            }
                            let picture = pictures.entry(SELF.to_owned()).or_insert_with(|| Picture {
                                who: "Tú".to_owned(), screen: false, size: (0, 0), pixels: None, frames: 0,
                            });
                            picture.size = (w, h);
                            picture.pixels = Some(pixels);
                            picture.frames += 1;
                        });
                    }
                    Some(q) => video::screen(source, on.clone(), q.1, q.2, q.3),
                }
                *slot = Some((on, publication));
            }
            event = events.recv() => match event {
                None | Some(RoomEvent::Disconnected { .. }) => return Err("Se perdió la conexión con la sala.".into()),
                Some(RoomEvent::TrackSubscribed { track, publication, participant }) => {
                    let who = participant.identity().to_string();
                    match track {
                        RemoteTrack::Audio(audio_track) => {
                            let mixer = mixer.clone();
                            tokio::spawn(async move {
                                let mut stream = NativeAudioStream::new(audio_track.rtc_track(), audio::RATE as i32, 1);
                                while let Some(frame) = stream.next().await {
                                    mixer.push(&who, &frame.data);
                                }
                                mixer.voices.lock().unwrap().remove(&who);
                            });
                        }
                        RemoteTrack::Video(video_track) => {
                            let shared = shared.clone();
                            let sid = publication.sid().to_string();
                            shared.pictures.lock().unwrap().insert(sid.clone(), Picture {
                                who, screen: publication.source() == TrackSource::Screenshare, size: (0, 0), pixels: None, frames: 0,
                            });
                            tokio::spawn(async move {
                                let mut stream = NativeVideoStream::new(video_track.rtc_track());
                                while let Some(frame) = stream.next().await {
                                    let (w, h, pixels) = video::to_rgba(frame.buffer.as_ref());
                                    let mut pictures = shared.pictures.lock().unwrap();
                                    let Some(picture) = pictures.get_mut(&sid) else { break };
                                    picture.size = (w, h);
                                    picture.pixels = Some(pixels);
                                    picture.frames += 1;
                                }
                            });
                        }
                    }
                }
                Some(RoomEvent::TrackUnsubscribed { publication, .. }) => {
                    shared.pictures.lock().unwrap().remove(&publication.sid().to_string());
                    choose(&room);
                }
                Some(RoomEvent::TrackPublished { .. } | RoomEvent::TrackUnpublished { .. } | RoomEvent::ParticipantDisconnected(_)) => choose(&room),
                Some(_) => {}
            }
        }
    }
}

struct App {
    shared: Arc<Shared>,
    mixer: Arc<audio::Mixer>,
    actions: mpsc::UnboundedSender<Action>,
    textures: HashMap<String, egui::TextureHandle>,
    camera: bool,
    screen: Option<usize>,
    quality: usize,
    report: Instant,
    started: Instant,
    /// Where to save one picture of the window, 15 seconds in: to check what is really drawn.
    photo: Option<String>,
}

impl eframe::App for App {
    fn ui(&mut self, ui: &mut egui::Ui, _: &mut eframe::Frame) {
        ui.horizontal(|ui| {
            let mut muted = self.mixer.muted.load(Ordering::Relaxed);
            if ui.toggle_value(&mut muted, "Silenciar").changed() {
                self.mixer.muted.store(muted, Ordering::Relaxed);
            }
            if ui.toggle_value(&mut self.camera, "Cámara").changed() {
                if self.camera {
                    nokhwa::nokhwa_initialize(|_| {});
                }
                let _ = self.actions.send(Action::Camera(self.camera));
            }
            let mut sharing = self.screen.is_some();
            if ui.toggle_value(&mut sharing, "Compartir pantalla").changed() {
                self.screen = sharing.then_some(self.quality);
                let _ = self.actions.send(Action::Screen(self.screen));
            }
            ui.add_enabled_ui(self.screen.is_none(), |ui| {
                egui::ComboBox::from_id_salt("calidad").selected_text(SCREEN[self.quality].0).show_ui(ui, |ui| {
                    for (i, q) in SCREEN.iter().enumerate() {
                        ui.selectable_value(&mut self.quality, i, q.0);
                    }
                });
            });
            ui.label(self.shared.status.lock().unwrap().as_str());
        });
        ui.horizontal_wrapped(|ui| {
            for (who, voice) in self.mixer.voices.lock().unwrap().iter_mut() {
                ui.add(egui::Slider::new(&mut voice.volume, 0.0..=2.0).text(who.as_str()));
            }
        });

        let mut pictures = self.shared.pictures.lock().unwrap();
        self.textures.retain(|sid, _| pictures.contains_key(sid));
        for (sid, picture) in pictures.iter_mut() {
            let Some(pixels) = picture.pixels.take() else { continue };
            let image = egui::ColorImage::from_rgba_unmultiplied([picture.size.0, picture.size.1], &pixels);
            match self.textures.get_mut(sid) {
                Some(texture) => texture.set(image, egui::TextureOptions::LINEAR),
                None => {
                    self.textures.insert(sid.clone(), ui.ctx().load_texture(sid, image, egui::TextureOptions::LINEAR));
                }
            }
        }
        let width = ui.available_width();
        for (sid, picture) in pictures.iter().filter(|(_, p)| p.screen) {
            if let Some(texture) = self.textures.get(sid) {
                ui.label(format!("Pantalla de {}", picture.who));
                ui.add(egui::Image::new(texture).max_width(width).max_height(ui.available_height() * 0.7));
            }
        }
        ui.horizontal_wrapped(|ui| {
            for (sid, _) in pictures.iter().filter(|(_, p)| !p.screen) {
                if let Some(texture) = self.textures.get(sid) {
                    ui.add(egui::Image::new(texture).fit_to_exact_size(egui::vec2(width / 4.0 - 12.0, width / 4.0 * 9.0 / 16.0)));
                }
            }
        });

        // What is really being received, to compare with the web app.
        let elapsed = self.report.elapsed().as_secs_f32();
        if elapsed >= 5.0 {
            let videos: Vec<String> = pictures.values_mut()
                .map(|p| format!("{}×{} {:.0} fps", p.size.0, p.size.1, std::mem::take(&mut p.frames) as f32 / elapsed))
                .collect();
            println!("recibe {} videos: {}", videos.len(), videos.join(", "));
            self.report = Instant::now();
        }
        if self.started.elapsed() > Duration::from_secs(15)
            && let Some(path) = self.photo.take()
        {
            let save = egui::ScreenshotCallback::new(move |shot| {
                let pixels: Vec<u8> = shot.pixels().iter().flat_map(|p| p.to_array()).collect();
                if let Err(e) = image::save_buffer(&path, &pixels, shot.width() as u32, shot.height() as u32, image::ExtendedColorType::Rgba8) {
                    eprintln!("foto: {e}");
                }
            });
            ui.ctx().send_viewport_cmd(egui::ViewportCommand::Screenshot(save));
        }
        ui.ctx().request_repaint_after(Duration::from_millis(33));
    }
}
