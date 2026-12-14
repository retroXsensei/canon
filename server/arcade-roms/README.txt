Canon Arcade - local ROM / disc folder (git-ignored)
=====================================================

Put your own legally obtained dumps here. Nothing in this folder except this
README is committed, and nothing here is copied into client/dist/. Canon serves
these files only through allowlisted, extensionless routes
(GET /api/arcade/rom/:slug and /api/arcade/bios/:name), so download managers
such as IDM do not grab them. Filenames must match exactly.

Slot              File(s), first match wins             Core (EmulatorJS)
----------------  ------------------------------------  -------------------------------
doom              DOOM.WAD, then DOOM1.WAD              prboom, non-threaded
                  (neither: the bundled Freedoom Phase 1 runs instead)
metal-slug        mslug.zip  + neogeo.zip (BIOS)        fbneo, non-threaded
sf3-3rd-strike    sfiii3nr1.zip (Japan 990512, NO CD,   fbneo, non-threaded
                  FBNeo set), then ssf2t.zip
                  (Super Street Fighter II Turbo fallback)
tekken-5-dr       tekken5dr.cso, then tekken5dr.iso     ppsspp (PSP), threaded WebGL2
                  then tekken3.chd / .pbp / .iso        pcsx_rearmed (PS1), non-threaded
                  (Tekken 3 fallback)

Notes
- The romsets must match the FBNeo version in EmulatorJS 4.2.3 (non-merged or
  split sets with the parent included).
- Tekken 5: Dark Resurrection (PSP) is used instead of Tekken 4 (there is no
  smooth browser PS2 / System 246 WASM core) and instead of Tekken Tag
  Tournament arcade (MAME 2003-Plus runs it single-threaded and imperfectly).
  PSP needs Chrome or Edge on localhost with cross-origin isolation and
  WebGL2. No PSP BIOS is needed.
- Tekken 5: DR on PSP is 1 player vs. CPU. 3rd Strike, Metal Slug and the
  Tekken 3 fallback support local 2-player (keyboard + gamepads).
- No file yet? Each slot also takes a drag-and-drop or file-picker load; that
  copy stays in browser memory only.
