# Handover

Developers: start with [DEVELOPMENT.md](DEVELOPMENT.md) for architecture, status and the roadmap.

Start with humanoit.bat. The [README](README.md) covers installation and what is included. Inspect local status before any change. Publishing needs the owner's approval.

1. Save your current project. In Body → Advanced try Male study or Female study. These are experimental body solves. Existing saved presets and custom fitting remain available.
2. Open Scene. Add a base character, a copy of the current one or a GLB. Click a character to select it, then move, turn or scale it. Edit this character opens its body, face and clothing. Every character stays in the scene when you change workspace. Saved .uhscene files include imported geometry, so keep them private.
3. Open Animation → MoCap. Import a video or record one, choose what to capture and select Track performance. Compare the video, the reconstructed skeleton and the character, then correct, trim or save the take. Under Apply to, hand it to any character in the scene. Live Motion is the second tab of the same page. Hands need the Hand landmarks package from Settings → Packages.
4. Import compatible animations in Animation → Library. Drop files onto the import control. Recordings, projects, source media and models must stay private.

Optional advanced integration requires a separately authorized Toyxyz installation. Set HUMANOIT_RGBMOCAP to its root. Run node integrations/rgbmocap/runner.mjs flowhmr for checks. With a local video path as the second argument it attempts reconstruction then FBX export under E:/Humanoit-Motion. Validate third-party cache settings and licenses before use. No model downloads were initiated.

Review the [test limitations](TESTING.md) before relying on a workflow.
