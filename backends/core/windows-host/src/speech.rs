//! Offline Windows synthesis and per-player audio. The shared worker runs on
//! its own MTA and controls admission, deadlines and cancellation.
use crate::winrt::Apartment;
use float_view_application_runtime_host::speech::{Dispatcher, Voice};
use float_view_backend_service::announcements::{Outcome, Reason, Speech};
use std::{
    sync::mpsc::{self, RecvTimeoutError},
    thread,
    time::Duration,
};
use windows::{
    Foundation::TypedEventHandler,
    Media::{
        Core::MediaSource,
        Playback::{MediaPlayer, MediaPlayerAudioCategory, MediaPlayerFailedEventArgs},
        SpeechSynthesis::{SpeechSynthesisStream, SpeechSynthesizer, VoiceInformation},
    },
    Win32::{
        Media::Audio::{IMMDeviceEnumerator, MMDeviceEnumerator, eMultimedia, eRender},
        System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance},
    },
    core::{HSTRING, IInspectable, Result},
};
use windows_future::AsyncStatus;

pub fn new() -> Dispatcher {
    Dispatcher::start(Engine::open)
}

fn english(language: &str) -> bool {
    language
        .split('-')
        .next()
        .is_some_and(|s| s.eq_ignore_ascii_case("en"))
}
fn supported(info: &VoiceInformation) -> bool {
    info.Language()
        .is_ok_and(|language| english(&language.to_string()))
}

fn voice() -> std::result::Result<VoiceInformation, Reason> {
    if let Ok(default) = SpeechSynthesizer::DefaultVoice()
        && supported(&default)
    {
        return Ok(default);
    }
    SpeechSynthesizer::AllVoices()
        .map_err(|_| Reason::EngineUnavailable)?
        .into_iter()
        .take(256)
        .find(supported)
        .ok_or(Reason::NoOfflineVoice)
}

fn output() -> Result<()> {
    // SAFETY: called after MTA initialization. Only inspect the default
    // playback device. Do not modify the device, session or system volume.
    unsafe {
        let devices: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_INPROC_SERVER)?;
        devices.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
    }
    Ok(())
}

struct Engine {
    synth: SpeechSynthesizer,
    _apartment: Apartment,
}

impl Engine {
    fn open(current: &dyn Fn() -> bool) -> std::result::Result<Self, Reason> {
        let apartment = Apartment::enter(false).map_err(|_| Reason::EngineUnavailable)?;
        let selected = voice()?;
        output().map_err(|_| Reason::AudioUnavailable)?;
        if !current() {
            return Err(Reason::EngineUnavailable);
        }
        let synth = SpeechSynthesizer::new().map_err(|_| Reason::EngineUnavailable)?;
        synth
            .SetVoice(&selected)
            .map_err(|_| Reason::EngineUnavailable)?;
        Ok(Self {
            synth,
            _apartment: apartment,
        })
    }
    fn synthesize(
        &self,
        speech: &Speech,
        current: &dyn Fn() -> bool,
    ) -> Result<Option<SpeechSynthesisStream>> {
        let op = self
            .synth
            .SynthesizeTextToStreamAsync(&HSTRING::from(speech.phrase()))?;
        while op.Status()? == AsyncStatus::Started {
            if !current() {
                let _ = op.Cancel();
                return Ok(None);
            }
            thread::sleep(Duration::from_millis(10));
        }
        op.GetResults().map(Some)
    }
}
impl Drop for Engine {
    fn drop(&mut self) {
        let _ = self.synth.Close();
    }
}

impl Voice for Engine {
    const SETTINGS_AVAILABLE: bool = true;
    fn play(
        &mut self,
        speech: &Speech,
        current: &dyn Fn() -> bool,
    ) -> std::result::Result<Outcome, Reason> {
        if !current() {
            return Ok(Outcome::Interrupted);
        }
        let Some(stream) = self
            .synthesize(speech, current)
            .map_err(|_| Reason::EngineUnavailable)?
        else {
            return Ok(Outcome::Interrupted);
        };
        let result = playback(&stream, speech.volume, current);
        let _ = stream.Close();
        result.map_err(|_| Reason::AudioUnavailable)
    }
}

fn playback(
    stream: &SpeechSynthesisStream,
    volume: u64,
    current: &dyn Fn() -> bool,
) -> Result<Outcome> {
    let player = MediaPlayer::new()?;
    let run = || -> Result<Outcome> {
        player.SetAutoPlay(false)?;
        player.CommandManager()?.SetIsEnabled(false)?;
        player.SetAudioCategory(MediaPlayerAudioCategory::Speech)?;
        player.SetVolume(volume.min(100) as f64 / 100.0)?;
        // A new player and bounded completion channel per utterance prevent a
        // stale MediaEnded or MediaFailed from completing its replacement.
        let (done, rx) = mpsc::sync_channel(1);
        let failed = done.clone();
        player.MediaEnded(&TypedEventHandler::<MediaPlayer, IInspectable>::new(
            move |_, _| {
                let _ = done.try_send(true);
                Ok(())
            },
        ))?;
        player.MediaFailed(
            &TypedEventHandler::<MediaPlayer, MediaPlayerFailedEventArgs>::new(move |_, _| {
                let _ = failed.try_send(false);
                Ok(())
            }),
        )?;
        let source = MediaSource::CreateFromStream(stream, &stream.ContentType()?)?;
        player.SetSource(&source)?;
        if !current() {
            return Ok(Outcome::Interrupted);
        }
        player.Play()?;
        while current() {
            match rx.recv_timeout(Duration::from_millis(10)) {
                Ok(true) => return Ok(Outcome::Finished),
                Ok(false) | Err(RecvTimeoutError::Disconnected) => {
                    return Err(windows::Win32::Foundation::E_FAIL.into());
                }
                Err(RecvTimeoutError::Timeout) => {}
            }
        }
        Ok(Outcome::Interrupted)
    };
    let result = run();
    let _ = player.Pause();
    let _ = player.Close();
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_installed_english_voices_match_the_shared_phrases() {
        for lang in ["EN-us", "en-GB", "en-AU", "en"] {
            assert!(english(lang))
        }
        for lang in ["", "fr-FR", "eng", "de-EN"] {
            assert!(!english(lang))
        }
    }
}
