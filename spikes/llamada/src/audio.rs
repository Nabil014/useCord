//! Own capture, mix and playback, so each person has their own volume.
//! The echo canceller is fed exactly what goes to the speaker, after the volumes.

use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use livekit::webrtc::native::apm::AudioProcessingModule;
use tokio::sync::mpsc::UnboundedSender;

pub const RATE: u32 = 48_000;
/// 10 ms of mono audio: the size the echo canceller works with.
const BLOCK: usize = RATE as usize / 100;

#[derive(Default)]
pub struct Voice {
    pub queue: VecDeque<i16>,
    pub volume: f32,
}

#[derive(Default)]
pub struct Mixer {
    /// By participant identity.
    pub voices: Mutex<HashMap<String, Voice>>,
    pub muted: AtomicBool,
}

impl Mixer {
    pub fn push(&self, who: &str, samples: &[i16]) {
        let mut voices = self.voices.lock().unwrap();
        let voice = voices.entry(who.to_owned()).or_insert_with(|| Voice { volume: 1.0, ..Default::default() });
        voice.queue.extend(samples);
        // If playback falls behind, drop the oldest instead of adding delay.
        let extra = voice.queue.len().saturating_sub(BLOCK * 20);
        voice.queue.drain(..extra);
    }

    fn next_block(&self) -> Vec<i16> {
        let mut sum = [0f32; BLOCK];
        for voice in self.voices.lock().unwrap().values_mut() {
            for slot in sum.iter_mut() {
                let Some(sample) = voice.queue.pop_front() else { break };
                *slot += sample as f32 * voice.volume;
            }
        }
        sum.iter().map(|s| s.clamp(i16::MIN as f32, i16::MAX as f32) as i16).collect()
    }
}

/// Keeps the devices open while it lives. Microphone blocks of 10 ms arrive on `to_room`.
pub fn start(mixer: Arc<Mixer>, to_room: UnboundedSender<Vec<i16>>) -> Result<(cpal::Stream, cpal::Stream), Box<dyn std::error::Error>> {
    let host = cpal::default_host();
    let input = host.default_input_device().ok_or("sin micrófono")?;
    let output = host.default_output_device().ok_or("sin altavoz")?;
    let apm = Arc::new(Mutex::new(AudioProcessingModule::new(true, true, true, true)));

    let mut in_config = input.default_input_config()?.config();
    in_config.sample_rate = RATE;
    let mut out_config = output.default_output_config()?.config();
    out_config.sample_rate = RATE;
    let in_channels = in_config.channels as usize;
    let out_channels = out_config.channels as usize;

    let playback_apm = apm.clone();
    let mut pending = VecDeque::new();
    let speaker = output.build_output_stream::<f32, _, _>(
        out_config,
        move |data, _| {
            for frame in data.chunks_mut(out_channels) {
                if pending.is_empty() {
                    let mut block = mixer.next_block();
                    let mut reference = block.clone();
                    if let Err(e) = playback_apm.lock().unwrap().process_reverse_stream(&mut reference, RATE as i32, 1) {
                        eprintln!("cancelación de eco: {e:?}");
                    }
                    pending.extend(block.drain(..));
                }
                let value = pending.pop_front().unwrap_or(0) as f32 / 32768.0;
                frame.fill(value);
            }
        },
        |e| eprintln!("altavoz: {e}"),
        None,
    )?;

    let mut block = Vec::with_capacity(BLOCK);
    let microphone = input.build_input_stream::<f32, _, _>(
        in_config,
        move |data: &[f32], _| {
            for frame in data.chunks(in_channels) {
                block.push((frame[0].clamp(-1.0, 1.0) * 32767.0) as i16);
                if block.len() < BLOCK {
                    continue;
                }
                let mut samples = std::mem::replace(&mut block, Vec::with_capacity(BLOCK));
                if let Err(e) = apm.lock().unwrap().process_stream(&mut samples, RATE as i32, 1) {
                    eprintln!("micrófono: {e:?}");
                }
                let _ = to_room.send(samples);
            }
        },
        |e| eprintln!("micrófono: {e}"),
        None,
    )?;

    speaker.play()?;
    microphone.play()?;
    Ok((microphone, speaker))
}

/// Muted microphones send silence, so the echo canceller keeps learning.
pub fn silence_if_muted(mixer: &Mixer, samples: &mut [i16]) {
    if mixer.muted.load(Ordering::Relaxed) {
        samples.fill(0);
    }
}
