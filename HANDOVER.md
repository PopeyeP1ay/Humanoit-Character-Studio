# Local handover

Start with humanoit.bat. Stay on feature/rgbmocap-integration. Do not publish without approval. Inspect local status before any change.

1. Save your current project. In Body → Advanced try Male study or Female study. These are experimental body solves. Existing saved presets and custom fitting remain available.
2. In Animation → Scene Studio choose Add copy of current character or Add GLB character. Duplicate, select an actor and position it. Set a height or lift, enable Show collision cylinders, then Play cast or Push forward. Use Pause to inspect values. Embedded animations can be selected per actor. Saving .uhscene includes imported geometry. Keep it private and save the original Creator project independently.
3. In MoCap choose a short local video and choose Body or Facial expressions. Use Track motion, then add to Library. On the Live Motion page start the camera explicitly and choose Record motion. Stop and open Animation → Library. Select the recording to trim a new clip or save .uhtake before closing the editor.
4. Import compatible animations in Animation → Library. Drop files onto the import control. Recordings, projects, source media and models must stay private.

Optional advanced integration requires a separately authorized Toyxyz installation on E:. Set HUMANOIT_RGBMOCAP to its root. Run node integrations/rgbmocap/runner.mjs flowhmr for checks. With a local video path as the second argument it attempts reconstruction then FBX export under E:/Humanoit-Motion. Validate third-party cache settings and licenses before use. No model downloads were initiated.

Next verify the complete editor with two real fitted characters, including face and clothing fidelity after GLB round trip, then support editable project references per actor. Review the [test limitations](TESTING.md) before relying on a workflow.
