use std::sync::{
    Once,
    atomic::{AtomicBool, Ordering},
};

static START: Once = Once::new();
static PLAYING: AtomicBool = AtomicBool::new(false);

pub fn playing() -> bool {
    START.call_once(|| {
        #[cfg(windows)]
        std::thread::spawn(watch_media);
    });
    PLAYING.load(Ordering::Relaxed)
}

#[cfg(windows)]
fn watch_media() {
    use std::time::Duration;
    use windows::{
        Media::{
            Control::{
                GlobalSystemMediaTransportControlsSessionManager as SessionManager,
                GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus,
            },
            MediaPlaybackType,
        },
        Win32::System::WinRT::{RO_INIT_MULTITHREADED, RoInitialize},
    };

    if unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.is_err() {
        return;
    }
    loop {
        if let Ok(manager) = SessionManager::RequestAsync().and_then(|request| request.join()) {
            while let Ok(sessions) = manager.GetSessions() {
                let playing = sessions.into_iter().any(|session| {
                    session.GetPlaybackInfo().is_ok_and(|info| {
                        info.PlaybackStatus() == Ok(PlaybackStatus::Playing)
                            && info
                                .PlaybackType()
                                .ok()
                                .and_then(|kind| kind.Value().ok())
                                .is_none_or(|kind| kind == MediaPlaybackType::Music)
                    })
                });
                PLAYING.store(playing, Ordering::Relaxed);
                std::thread::sleep(Duration::from_millis(550));
            }
        }
        PLAYING.store(false, Ordering::Relaxed);
        std::thread::sleep(Duration::from_secs(4));
    }
}
