# Changelog

## 3.0.0 preview 1

Everything new since 2.9.0 preview 2.

- Registered the missing Video icon and retained the local MoCap shortcut.
- Added Creator body studies and corrected the absent male mannequin claim.
- Added worker-backed video analysis, cancel and retry, live motion recording, trimming and UHTake files.
- Added BVH and embedded glTF selection, multi-clip and drop imports and upstream foot placement.
- Added Scene Studio, GLB actor cloning, cast archives, synchronized playback, collision visualization and basic impulse tests.
- Added an optional Toyxyz command-line adapter. Its runtime is not included.
- Excluded recording and scene files from Git and the source asset audit allowlist.
- One scene shared by every workspace, with a hierarchy, properties, transform tools, undo and several editable characters.
- Hair, mustache and beard strands from a 3D head with green skin, using mesh-2-hair.
- Made-to-measure tops, dresses, skirts, trousers and shorts, drafted from the character and sewn on the body inside Humanoit. No cloth solver install needed.
- Choose RGB MoCap or MediaPipe for body tracking, in MoCap videos and in Live Motion. Only the chosen one runs. RGB MoCap finds and follows the performer alone, also when crawling or cut off by the picture, and ignores cars and trees. It has no fingers. The camera follows a walking character.
- RGB MoCap high accuracy: an optional model that follows arms and legs more closely. Its publisher allows noncommercial use only.
- See the tracked character in a MoCap video: **Video view** switches between Original, Highlight character and Body colors. The video itself stays as it is.
- Click a character in a MoCap video to follow only them, also with other people in the picture.
- Tongue controls under **Face → Expression**: in and out, scale, width, thickness, sideways, up and down, curl and roll. The tongue now really leaves the mouth, in the editor, in animation and in exported expression shapes.
- 51 more expressions in groups: Happy, Sad and afraid, Angry, Surprised, Thinking, Playful and Tongue. New sliders for each brow, each smile side, sneer, squint, lip bite, lip press, cheeks, mouth shift, jaw clench and chin.
- 44 looping motions under **Animation → Library**: moving, everyday, exercise and dance. They sit beside Idle and fit any character.
- 28 test animations in the same place: every part of the head with ears, tongue and throat, every part of the body, all expressions in a row, and one test that runs the whole character.
- 24 new faces under **Face**, 12 in a **Male** and 12 in a **Female** section. Their portraits are drawn once on your computer.
- Every character in a scene plays its own motion at the same time. Choosing another character no longer stops the motions or returns anyone to the T-pose.
- Characters push, hit and resist each other, while they play and while you move or rotate them. Joints give way and spring back.
- **Physics** in the Scene panel: automatic or manual weight, joint strength and softness, with sliders for joint range, bounce and hit reaction, and for every single joint.
- **Pull joints** (T) in Scene drags an arm, leg, hand or head with the mouse. It stays where you leave it, also while a motion plays. **Reset joints** puts it back.
- Characters touch the real surface of furniture and other objects. They sit on a seat, stop at a side and push small things. New loop **Sit**.
- Mouths open around things. Drag a small object to the lips, or select it and choose **Physics → Put in mouth**. The jaw and lips fit its size, hold it while the character moves, and close when you take it out.
- **Left hand holds** and **Right hand holds** let a character grip another.
- **Pull joints** on the hips bends the whole body. The feet stay on the floor, hips and knees bend, and the back leans to keep the balance. Pull the hips back and down onto a seat and the character sits. It stays that way and takes one undo step.
- Soft parts of the body move when a character walks, is hit, is pulled by hand, moved or turned. **Physics → Soft body movement** sets how much.
- Touching skin holds until it is pulled hard enough to slip, best with the hands. **Physics → Skin grip** sets it. Heavy characters are slower to pull.
- Mouths know their teeth, jaw limit and tongue. The upper lip lifts by itself, lips press thinner around an object, the jaw opens until the lower teeth are clear, and the tongue moves down and back.
- **Timeline** in the Scene panel shows the motions of all characters together. Give each one several motions in a row, with a smooth change between them.
- Live Motion can track the body over a playing motion. **Body over motion** sets the strength.
- Skin and clothing dent where they are pressed. **Skin softness** sets how much.
- The bodysuit stays visible on characters that are not selected, sleeves of a captured outfit follow the arm, and boots stand on the floor.
- Two characters in a scene draw about 1.5 times as many frames per second.
- Live Motion no longer hides the character behind the mirror of the Play page.
- **Amos Thorne**, a new main character beside Petite and Anime: an old harbour mechanic with an aged face, a long beard, work clothes, a lit cigarette and his own smoking motion. **Amos Thorne, ready to play** in the Scene panel loads him with everything and starts him.
- **Age** under **Face**: 11 shapes for sagging lids, bags, hollow temples and cheeks, folds, jowls and more, with four starting points in Precision.
- A lit **Cigarette** for any Humanoit character, under **Physics → Smoking** in Scene. Its ember glows when the character inhales, ash grows and falls, smoke drifts from the tip and a breath of smoke follows.
- New loop **Smoke a cigarette**: the right hand takes it out and puts it back, then a look to the left, one to the right, and standing at ease.
- Beards, moustaches and head hair can be grown from a character's own skin (used for Amos).
- Fully dressed characters with strand hair play much faster in Scene. While playing, clothes follow the body with a quicker fit. Paused, they are fitted exactly.
- **Cargo pockets** can be switched off on the cargo jeans.
- The interface label now reads 3.0.
- Motion capture stays upright when the performer walks up to the camera and the legs leave the picture.
- Rebuilt video motion capture: body, hands, face and sound, visible overlays, corrections, and playback on any character in the scene.
- New look with one header row, an icon rail for tool pages and a matching start screen. Removed the donation button.
- Details, measurements and open work are in DEVELOPMENT.md.

- The README explains requirements, installation, updates, what is included and what is downloaded. It shows Amos in a silent 10-second clip.
- **Install-and-Start.bat** installs again when an update changes the dependency list. Windows scripts keep Windows line endings in every download.

One new dependency, onnxruntime-web 1.31.1. Run `npm ci` after updating.

### Known limits

- Exported files do not contain the cigarette or its smoke.
- When another character is the active one, Amos's jeans lose their denim detail and his jacket shows a small gap.
- There is no ragdoll, balance, stepping or getting up yet.
- The first playback of a fully dressed character can take a few seconds to start.
