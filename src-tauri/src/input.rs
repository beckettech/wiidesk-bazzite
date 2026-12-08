use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::{Duration, Instant};

use gilrs::{Axis, Button, EventType, Gilrs};
use serde::Serialize;
use tauri::{AppHandle, Emitter};

const TICK: Duration = Duration::from_millis(16);
const REPEAT_DELAY: Duration = Duration::from_millis(400);
const REPEAT_RATE: Duration = Duration::from_millis(120);
const STICK_ON: f32 = 0.5;
const STICK_OFF: f32 = 0.3;
const POINTER_DEADZONE: f32 = 0.12;
const POINTER_SCREENS_PER_SEC: f32 = 1.2;
const VALVE_VENDOR: u16 = 0x28de;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Dir {
    Up,
    Down,
    Left,
    Right,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Key {
    A,
    B,
    Start,
    Prev,
    Next,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Nav {
    Move { dir: Dir },
    Press { key: Key },
    Pointer { dx: f32, dy: f32 },
}

#[derive(Default)]
pub struct Mapper {
    dpad: [bool; 4],
    left: (f32, f32),
    right: (f32, f32),
    stick_dir: Option<Dir>,
    held: Option<(Dir, Instant)>,
    last_tick: Option<Instant>,
}

impl Mapper {
    pub fn button(&mut self, button: Button, pressed: bool) -> Option<Nav> {
        let key = match button {
            Button::South => Key::A,
            Button::East => Key::B,
            Button::Start => Key::Start,
            Button::LeftTrigger | Button::LeftTrigger2 => Key::Prev,
            Button::RightTrigger | Button::RightTrigger2 => Key::Next,
            Button::DPadUp => return self.set_dpad(0, pressed),
            Button::DPadDown => return self.set_dpad(1, pressed),
            Button::DPadLeft => return self.set_dpad(2, pressed),
            Button::DPadRight => return self.set_dpad(3, pressed),
            _ => return None,
        };
        pressed.then_some(Nav::Press { key })
    }

    fn set_dpad(&mut self, slot: usize, pressed: bool) -> Option<Nav> {
        self.dpad[slot] = pressed;
        None
    }

    pub fn axis(&mut self, axis: Axis, value: f32) {
        match axis {
            Axis::LeftStickX => self.left.0 = value,
            Axis::LeftStickY => self.left.1 = value,
            Axis::RightStickX => self.right.0 = value,
            Axis::RightStickY => self.right.1 = value,
            _ => {}
        }
    }

    pub fn tick(&mut self, now: Instant) -> Vec<Nav> {
        let mut out = Vec::new();
        let dt = self
            .last_tick
            .map_or(Duration::ZERO, |last| now - last)
            .min(Duration::from_millis(100));
        self.last_tick = Some(now);

        self.stick_dir = stick_dir(self.left, self.stick_dir);
        let dpad_dir = [Dir::Up, Dir::Down, Dir::Left, Dir::Right]
            .into_iter()
            .zip(self.dpad)
            .find_map(|(dir, down)| down.then_some(dir));
        match (dpad_dir.or(self.stick_dir), self.held) {
            (None, _) => self.held = None,
            (Some(dir), Some((held, next))) if dir == held => {
                if now >= next {
                    out.push(Nav::Move { dir });
                    self.held = Some((dir, next + REPEAT_RATE));
                }
            }
            (Some(dir), _) => {
                out.push(Nav::Move { dir });
                self.held = Some((dir, now + REPEAT_DELAY));
            }
        }

        if let Some((dx, dy)) = pointer_delta(self.right, dt) {
            out.push(Nav::Pointer { dx, dy });
        }
        out
    }
}

fn stick_dir((x, y): (f32, f32), current: Option<Dir>) -> Option<Dir> {
    let threshold = if current.is_some() { STICK_OFF } else { STICK_ON };
    if x.abs().max(y.abs()) < threshold {
        return None;
    }
    Some(match (x.abs() > y.abs(), x > 0.0, y > 0.0) {
        (true, true, _) => Dir::Right,
        (true, false, _) => Dir::Left,
        (false, _, true) => Dir::Up,
        (false, _, false) => Dir::Down,
    })
}

fn pointer_delta((x, y): (f32, f32), dt: Duration) -> Option<(f32, f32)> {
    let magnitude = x.hypot(y);
    if magnitude < POINTER_DEADZONE || dt.is_zero() {
        return None;
    }
    let tilt = ((magnitude - POINTER_DEADZONE) / (1.0 - POINTER_DEADZONE)).min(1.0);
    let distance = tilt * tilt * POINTER_SCREENS_PER_SEC * dt.as_secs_f32();
    Some((x / magnitude * distance, -y / magnitude * distance))
}

pub struct PadInfo<'a> {
    pub name: &'a str,
    pub vendor: Option<u16>,
}

impl PadInfo<'_> {
    fn ignored(&self) -> bool {
        self.name.to_ascii_lowercase().contains("extest")
    }

    fn is_steam_virtual(&self) -> bool {
        self.vendor == Some(VALVE_VENDOR)
            || self.name.contains("X-Box 360 pad")
            || self.name.contains("Steam Virtual Gamepad")
    }
}

pub fn accepts(pad: &PadInfo, all: &[PadInfo]) -> bool {
    !pad.ignored()
        && (pad.is_steam_virtual() || !all.iter().any(|p| !p.ignored() && p.is_steam_virtual()))
}

static PAUSED: AtomicBool = AtomicBool::new(false);

pub fn pause(paused: bool) {
    PAUSED.store(paused, Ordering::Relaxed);
}

pub fn spawn(app: AppHandle) {
    thread::spawn(move || {
        let mut gilrs = match Gilrs::new() {
            Ok(gilrs) => gilrs,
            Err(err) => {
                eprintln!("wiidesk: gamepad input unavailable: {err}");
                return;
            }
        };
        let mut mapper = Mapper::default();
        loop {
            while let Some(event) = gilrs.next_event() {
                if PAUSED.load(Ordering::Relaxed) {
                    mapper = Mapper::default();
                    continue;
                }
                if event.event == EventType::Disconnected {
                    mapper = Mapper::default();
                    continue;
                }
                let pads: Vec<_> = gilrs
                    .gamepads()
                    .map(|(id, pad)| (id, pad.name().to_owned(), pad.vendor_id()))
                    .collect();
                let all: Vec<PadInfo> = pads
                    .iter()
                    .map(|(_, name, vendor)| PadInfo { name, vendor: *vendor })
                    .collect();
                let accepted = pads
                    .iter()
                    .zip(&all)
                    .any(|((id, ..), pad)| *id == event.id && accepts(pad, &all));
                if !accepted {
                    continue;
                }
                let nav = match event.event {
                    EventType::ButtonPressed(button, _) => mapper.button(button, true),
                    EventType::ButtonReleased(button, _) => mapper.button(button, false),
                    EventType::AxisChanged(axis, value, _) => {
                        mapper.axis(axis, value);
                        None
                    }
                    _ => None,
                };
                if let Some(nav) = nav {
                    let _ = app.emit("nav", nav);
                }
            }
            if !PAUSED.load(Ordering::Relaxed) {
                for nav in mapper.tick(Instant::now()) {
                    let _ = app.emit("nav", nav);
                }
            }
            thread::sleep(TICK);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ms(start: Instant, millis: u64) -> Instant {
        start + Duration::from_millis(millis)
    }

    fn moves(out: &[Nav]) -> Vec<Dir> {
        out.iter()
            .filter_map(|nav| match nav {
                Nav::Move { dir } => Some(*dir),
                _ => None,
            })
            .collect()
    }

    #[test]
    fn face_buttons_bumpers_and_triggers_map_to_keys() {
        let mut m = Mapper::default();
        let press = |m: &mut Mapper, b| m.button(b, true);
        assert_eq!(press(&mut m, Button::South), Some(Nav::Press { key: Key::A }));
        assert_eq!(press(&mut m, Button::East), Some(Nav::Press { key: Key::B }));
        assert_eq!(press(&mut m, Button::Start), Some(Nav::Press { key: Key::Start }));
        for b in [Button::LeftTrigger, Button::LeftTrigger2] {
            assert_eq!(press(&mut m, b), Some(Nav::Press { key: Key::Prev }));
        }
        for b in [Button::RightTrigger, Button::RightTrigger2] {
            assert_eq!(press(&mut m, b), Some(Nav::Press { key: Key::Next }));
        }
    }

    #[test]
    fn guide_select_x_y_and_releases_emit_nothing() {
        let mut m = Mapper::default();
        for b in [Button::Mode, Button::Select, Button::West, Button::North] {
            assert_eq!(m.button(b, true), None);
        }
        assert_eq!(m.button(Button::South, false), None);
    }

    #[test]
    fn dpad_moves_once_then_repeats_after_delay() {
        let t = Instant::now();
        let mut m = Mapper::default();
        m.button(Button::DPadRight, true);
        assert_eq!(moves(&m.tick(t)), [Dir::Right]);
        assert!(moves(&m.tick(ms(t, 16))).is_empty());
        assert!(moves(&m.tick(ms(t, 399))).is_empty());
        assert_eq!(moves(&m.tick(ms(t, 400))), [Dir::Right]);
        assert!(moves(&m.tick(ms(t, 500))).is_empty());
        assert_eq!(moves(&m.tick(ms(t, 520))), [Dir::Right]);
        m.button(Button::DPadRight, false);
        assert!(moves(&m.tick(ms(t, 700))).is_empty());
        m.button(Button::DPadRight, true);
        assert_eq!(moves(&m.tick(ms(t, 716))), [Dir::Right]);
    }

    #[test]
    fn left_stick_moves_with_hysteresis() {
        let t = Instant::now();
        let mut m = Mapper::default();
        m.axis(Axis::LeftStickY, 0.4);
        assert!(moves(&m.tick(t)).is_empty());
        m.axis(Axis::LeftStickY, -0.6);
        assert_eq!(moves(&m.tick(ms(t, 16))), [Dir::Down]);
        m.axis(Axis::LeftStickY, -0.35);
        assert!(moves(&m.tick(ms(t, 32))).is_empty());
        assert_eq!(moves(&m.tick(ms(t, 416))), [Dir::Down]);
        m.axis(Axis::LeftStickY, -0.2);
        assert!(moves(&m.tick(ms(t, 432))).is_empty());
        m.axis(Axis::LeftStickX, -0.9);
        assert_eq!(moves(&m.tick(ms(t, 448))), [Dir::Left]);
    }

    #[test]
    fn dpad_wins_over_stick_and_stick_never_moves_pointer() {
        let t = Instant::now();
        let mut m = Mapper::default();
        m.axis(Axis::LeftStickX, 1.0);
        m.button(Button::DPadUp, true);
        let out = m.tick(t);
        assert_eq!(out, [Nav::Move { dir: Dir::Up }]);
    }

    #[test]
    fn right_stick_pointer_has_deadzone_and_acceleration() {
        let t = Instant::now();
        let pointer = |x: f32, y: f32| {
            let mut m = Mapper::default();
            m.tick(t);
            m.axis(Axis::RightStickX, x);
            m.axis(Axis::RightStickY, y);
            m.tick(ms(t, 16)).into_iter().find_map(|nav| match nav {
                Nav::Pointer { dx, dy } => Some((dx, dy)),
                _ => None,
            })
        };
        assert_eq!(pointer(0.1, 0.0), None);
        let (half, _) = pointer(0.5, 0.0).unwrap();
        let (full, _) = pointer(1.0, 0.0).unwrap();
        assert!(half > 0.0 && full > 3.0 * half);
        let (_, up) = pointer(0.0, 1.0).unwrap();
        assert!(up < 0.0);
        assert!((full - POINTER_SCREENS_PER_SEC * 0.016).abs() < 1e-4);
    }

    #[test]
    fn pointer_waits_for_a_previous_tick() {
        let mut m = Mapper::default();
        m.axis(Axis::RightStickX, 1.0);
        assert!(m.tick(Instant::now()).is_empty());
    }

    #[test]
    fn steam_virtual_pad_shadows_the_physical_pad() {
        let physical = PadInfo { name: "Xbox Wireless Controller", vendor: Some(0x045e) };
        let virtual_pad = PadInfo { name: "Microsoft X-Box 360 pad 0", vendor: Some(0x045e) };
        let extest = PadInfo { name: "extest fake device", vendor: Some(VALVE_VENDOR) };
        let all = [physical, virtual_pad, extest];
        assert!(!accepts(&all[0], &all));
        assert!(accepts(&all[1], &all));
        assert!(!accepts(&all[2], &all));
    }

    #[test]
    fn physical_pad_is_used_when_no_virtual_pad_exists() {
        let all = [
            PadInfo { name: "Xbox Wireless Controller", vendor: Some(0x045e) },
            PadInfo { name: "extest fake device", vendor: Some(VALVE_VENDOR) },
        ];
        assert!(accepts(&all[0], &all));
        let valve = [PadInfo { name: "Steam Deck", vendor: Some(VALVE_VENDOR) }];
        assert!(accepts(&valve[0], &valve));
    }

    #[test]
    fn nav_events_serialize_to_the_ui_shape() {
        let json = |nav| serde_json::to_string(&nav).unwrap();
        assert_eq!(json(Nav::Move { dir: Dir::Left }), r#"{"kind":"move","dir":"left"}"#);
        assert_eq!(json(Nav::Press { key: Key::Start }), r#"{"kind":"press","key":"start"}"#);
        assert_eq!(json(Nav::Pointer { dx: 0.5, dy: -0.25 }), r#"{"kind":"pointer","dx":0.5,"dy":-0.25}"#);
    }
}
