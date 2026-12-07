# Steam Input layout

Set this per shortcut in Steam (Controller settings for the WiiDesk shortcut), starting from the "Gamepad" template:

| Input | Binding |
| --- | --- |
| Left stick | Joystick (left stick) |
| D-pad | D-pad |
| Right stick | Joystick (right stick). Not "Mouse" or "Joystick Mouse", or the pointer moves twice. |
| A, B, LB, RB, LT, RT, Start | Same buttons |
| Guide | Unbound in this layout (Steam keeps it for Quick Access and the overlay) |

## Exporting the template (to do on the couch PC)

No `.vdf` ships yet. A hand-written one would not match what Steam writes for its own controller types, so it has to be exported from a layout that works.

1. In Game Mode, add the installed WiiDesk as a non-Steam game and open Controller settings for it.
2. Start from the "Gamepad" template, apply the table above, and confirm with the menu on screen: every D-pad, stick, bumper, trigger and Start action works, the pointer moves once per stick tilt, and Guide still opens Quick Access.
3. Choose "Export Layout", name it `WiiDesk`, and copy the exported `.vdf` (find the newest one under `~/.local/share/Steam/steam_input/` or `userdata/<account>/config/controller_configs/`; the exact folder is to be confirmed on the device) into `steam-input/wiidesk.vdf` in this repository. Check the file for account names or ids before committing.
4. Packaging (M4) installs it into the same folder on the user's machine and tells them how to pick it under Community Layouts.
