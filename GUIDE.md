# PLTrainer 1.0.0 Player and Map Editor Guide

Open **Docs** from the map library to read this guide in the game. The guide covers how to play, how to build and share maps, and what each editor tool does.

## Quick start and controls

Select a map card to preview its arena, mode, starting score, latency, and any record. Choose **Play** to start. Scroll over a map preview, editor canvas, or post-run view to zoom around the pointer. Drag to pan. In the editor, start the pan over empty space. During active gameplay the camera follows your snake and adjusts its zoom with score.

- **Arrow keys or W/A/S/D** — Steer. The snake moves forward automatically. Turn up, down, left, or right. You can continue forward or turn perpendicular to your heading. Direct reversals are disallowed.
- **Shift** — Hold for manual boost. Release it to return to normal rubbing behavior.
- **X** — Cycle **Snake**, **Snake + X-Ray**, and **X-Ray Only**, including in the editor. X-Ray reveals the centerlines used to inspect close passes and collisions.
- **I** — Toggle Diagnostics during or after a run. It shows speed in world units per second, rubbing charge, boost state, distance to an eligible surface, FPS, and the latest, average, minimum, and maximum keypress-to-turn delay from up to 20 turns. The delay measures the time from the browser key event to the first draw that shows the turn.
- **M** — Return to Maps. Freestyle asks you to confirm before ending the session.
- **Enter, R, E, P, C after a run** — Respawn, reset the camera, edit the map, open Player settings, or open Colors, respectively.
- **1 and 2** — Download ScreenCam PNGs when enabled. See ScreenCam below.
- **Shift-click and right-drag in the editor** — Toggle an object in the selection or draw a selection box. **Right-click** opens the copy or paste menu. **Backspace or Delete** removes the selected objects or the most recent vertex while drawing a trace. **Space** adds a previewed trace vertex or finishes a trace recording. **Escape** cancels active placement or trace tools and closes dialogs where applicable.

## Gamemodes, scoring, and respawning

### Freestyle

Practice freely in a continuous arena. If you crash, the last body stays visible for review and has no collision or rubbing effect. Bots continue moving and respawning while you inspect the arena, use the map editor, or change settings. Press **Enter** or click **Respawn** to rejoin the same session. The same large centered countdown used for the initial spawn also appears before respawns when the configured time is greater than zero. Choose **Maps**, then confirm, to end the session. Freestyle has no personal best.

### Navigation

Reach the green goal with your head to verify the course. Verification appears on its map card and preview. Back in the editor, you can reposition, resize, rotate, or remove the goal.

### Tracer

Follow the dashed target route in order, then reach its end box. Live accuracy grades your progress along the route so far. The final result includes the full target, so an incomplete run can lose credit for the portion left unfinished. Compare **Target path** and **Your path** in the post-run view. **Easy**, **Medium**, **Hard**, and **Pro** set how much deviation is allowed. The library records your best accuracy for the saved course.

### Survival

Stay alive as long as possible. A hotspot starts with an expanding warning, then becomes lethal to your head for its active duration. A repeating hotspot waits until its lethal phase ends, counts down its respawn delay, then starts a new warning. Hotspots can vary their timing independently. The library records the best survival time.

## Player settings and physics

Open **Player settings** from a map card, the editor toolbar, or the post-run controls.

- **Starting score** sets the target snake length and starting zoom. It accepts 0–100,000 points. The body grows forward from spawn as you travel. Each life starts at the configured score, and the camera adjusts to the score of that life.
- **Additional latency** adds 0–1,000 ms of simulated player input delay. **Speed multiplier** scales movement speed for you and the bots. A value of 1 uses normal speed. The multiplier must be positive.
- **Countdown** sets the wait in seconds before the first spawn and before each Freestyle respawn. Use 0 for no countdown. A fixed spawn may still wait for a clear location after the timer ends.
- **Respawn mode** appears in Freestyle. **Fixed** returns you to the authored point and heading when clear. **Random** chooses a clear location and a new cardinal heading for each respawn. Your first life starts at the authored spawn in either mode.
- **Player layer** draws your body above or below obstacles. This can make parallel runs through the visible width of a snake segment easier to read.

Walls are solid. The arena boundary is also solid. A snake segment's visible width surrounds a thin, collidable centerline. Your head can pass through the outer body without crashing. Use X-Ray to see the distinction.

Travel alongside a boostable surface to build speed through rubbing. Sparks appear along the visible surface while you rub, and the speed can linger after you pull away. Non-boostable walls use dashed borders. Non-boostable snake segments have spaced white dashes down the center. Hold **Shift** for manual boost. The same server-derived boost model applies across modes, trace recording, and bots. Bots gain boost by rubbing.

## Editor toolbar, saving, and JSON

Choose **New map** to start with a template or **Edit** to modify an existing map. The canvas previews the current draft. The **Visual** sidebar edits arena objects and mode tools. The toolbar contains the map-wide settings.

- **Rename** — Click the title or pencil, type the name, then press **Enter** or leave the field. **Escape** cancels the rename.
- **Edit Description** — Open the info button between the title and **Gamemode**. Enter instructions or context and choose **Apply to draft**, then **Save map**. Clear the text to remove a description. Saved descriptions open from the info icon beside the name in the library and preview and travel with the map JSON.
- **Gamemode and Difficulty** — Changing mode requires confirmation. The previous mode's target trace, goal, or hotspots are replaced or removed as appropriate. A switch to Navigation adds a default goal. A switch to Survival adds starter hotspots. **Difficulty** appears in Tracer.
- **Undo, Cancel, and Save map** — Undo reverses the last draft edit. A drag is one edit. Cancel prompts before discarding unsaved work. Save validates the draft and stores it in this browser. Saving changes that alter a course can reset its record. The editor flags this when a record exists. Names, descriptions, and appearance edits preserve the course record.
- **JSON** — Edit the whole definition, including settings, obstacles, trace points, hotspots, and bots. Click **Apply JSON to draft** before **Save map**. The editor validates the JSON and asks for confirmation if it changes modes. A JSON error leaves the existing draft available. Apply or discard pending JSON changes before switching back to Visual editing.

If you edit a map during a Freestyle session, saved layout changes take effect the next time you open the map. Your current arena and bots continue while you edit. Player settings for the next life and applicable appearance changes can take effect in the current session.

### JSON field reference

- **Map definition** — The current map schema is **schemaVersion** 1. **Name** and **description** identify the map. **Mode** uses **freestyle**, **navigation**, **tracer**, or **survival**. **Arena** contains **width** and **height**. **Spawn** contains **x**, **y**, and **direction**. Directions are **up**, **down**, **left**, and **right**.
- **Player settings** — **startingScore**, **latencyMs**, **speedMultiplier**, and **countdown** correspond to the toolbar settings. **playerLayer** uses **above** or **below**. **playerSpawnMode** uses **fixed** or **random**.
- **Obstacles** — Each entry has an **id**, **x**, **y**, **width**, **height**, and **boostable**. Use **kind** set to **snake-segment** for a snake segment. Its width is the length and its height is the displayed thickness. **Rotation** is measured in degrees around the object's center. **Color** is the wall fill or snake body. **borderColor** applies to walls and **tracerColor** to snake segments. Color values are six-digit hex colors.
- **Mode data** — **Goal** is a rectangle or null. In Tracer, null makes the end box follow the final leg. **Trace** is an array of X/Y points in route order, and **traceDifficulty** sets its difficulty. **Hotspots** store **id**, **x**, **y**, **radius** (half-size), **start**, **warning**, **active**, and an optional **repeat** delay. A timing can be one number or an object with **min** and **max**.
- **Bots** — Each entry stores **id**, **type** (currently **passive-heuristic**), **x**, **y**, **direction**, **spawnMode**, **respawnDelay**, and **startingScore**. An optional **patrol** rectangle sets the target's patrol area. Open a built-in map's **JSON** dialog to inspect its complete definition.

## Arena, spawn, and object selection

### Arena and player spawn

Map positions and sizes use world units. Coordinates start at the top-left, with X increasing right and Y increasing down. Under **Arena**, edit **Width** and **Height** directly, or left-click the border or empty arena floor and drag a resize arrow. The arrows move one edge at a time. Visual shrinking stops before cutting off the map contents. Resize and rotation handles take pointer priority when they overlap an object.

Drag the player spawn marker to move it, or edit its **X**, **Y**, and **Direction** under **Player spawn**. In Tracer, the first target point sets the play spawn and the first segment sets its heading. Moving that marker on its own adjusts the start of the target route. The separate **Recording spawn** controls where **Play to Create Trace** starts.

### Selection, movement, rotation, and copying

- **Select and move** — Click an object, then drag it to move it. **Shift-click** toggles objects in the selection. **Right-drag** replaces the selection with the objects touched by the box. Drag a selected object to move the group, or set the selection's bounding-box **X** and **Y** to move it precisely while preserving spacing.
- **Edit shared fields** — With multiple objects selected, the sidebar shows fields available to every selected object. Walls and snake segments can share color and boostability. Wall height and snake thickness are edited in separate selections. A mixed numeric field starts blank and a mixed toggle shows an indeterminate state. Enter a value to apply it to the entire selection. Mixed color pickers can apply a new color or reuse the displayed color across the group.
- **Rotate and resize** — Drag the round handle for 90° rotation. Individual walls, snake segments, bot spawn markers, and Navigation goals have a rotation handle. A group rotates around its shared center. The player spawn and its heading can move and rotate with a group. A Tracer spawn carries its trace with it. Drag an object's edge or resize handle, or use its size fields, to resize supported objects.
- **Copy and paste** — Right-click a wall, snake segment, hotspot, bot, or Navigation goal to copy it. Click or right-click empty map space and choose **Paste**. For groups, use **Copy selection** or right-click a selected item. Preview outlines show placement when the copy fits. The player spawn is excluded from copies. A map supports one Navigation goal.
- **Delete** — Use **Backspace**, **Delete**, or the inspector's remove action. Deleting a group removes its deletable members and keeps the player spawn marker.

## Obstacles, colors, and corner joins

Choose **Place Obstacle**, then **Add Wall** or **Add Snake Segment**. The editor finds an open spot and selects the new obstacle automatically. Drag it to position it, use the side handles to resize it, or use the rotation handle. Angles are cardinal at 0°, 90°, 180°, or 270°.

- **Wall** — Edit X, Y, width, and height. **Boostable edges** allows rubbing along the sides. **Fill color** and **Border color** belong to each wall.
- **Snake Segment** — Edit X, Y, **Length**, and **Thickness**. The thickness slider spans the displayed snake width from 0.05 to 0.16 world units. **Boostable centerline** makes the segment eligible for rubbing. **Body color** and **X-Ray color** control its two render modes. White dashes on non-boostable segments keep their world-space length and spacing as you zoom, and only full dashes appear.
- **Join a corner** — Hold **Alt** or **Option** while dragging one snake segment near the endpoint of a perpendicular segment. When the endpoints match, the visible bodies render with a joined corner and keep their original centerline collision geometry.
- **Map-wide Colors** — The map card's **Colors** menu and the post-run **C** shortcut control the player body, X-Ray line and head, arena border, and mode colors when applicable. Mode colors include the endpoint, Tracer target and traveled paths, and Survival warning and active hotspots. **Reset colors** restores those settings. Change obstacle colors on the selected objects in the editor.

## Mode-specific editor tools

### Navigation goal

Use **Add goal** if the map has none. Click or drag the green box to select or move it. Drag the handles to resize or rotate it. The **Goal** fields set X, Y, width, and height. Use **Remove goal**, **Backspace**, or **Delete** with the goal selected to remove it.

### Target trace and end box

- **Draw trace** — Click to place the first point. Drag to aim a horizontal or vertical segment from the last point, then press **Space** or click **Add vertex** to commit the preview. Repeat for each leg. **Remove last** or **Backspace** removes the last vertex. **Escape** leaves the tool.
- **Move corners** — Select the tool and drag an existing vertex. Its connecting segments adjust to keep the route cardinal.
- **Play to Create Trace** — Start from **Recording spawn** after a three-second countdown. Steer to record the route. The tail stays at the start while the route grows. Press **Space** or choose **Finish trace**, then **Confirm** to replace the draft's target path. **Retry** starts a new recording and **Exit** returns to the draft. A trace needs at least two points, with a limit of 500.
- **End box** — The default box follows the last segment. Resize it on the map or edit its X, Y, width, and height to override it. Choose **Follow trace end** to return to the automatically placed box.

### Survival hotspots

- **Place hotspot** — Choose the tool and click the canvas. Select a hotspot by clicking it or using the **Hotspot** menu. Drag to move it or drag the lower-right handle to resize it. X and Y locate its center. **Half-size** measures from the center to an edge, so the full side is twice that value.
- **Timing in seconds** — **First warning** is the delay from the start of the run to the first warning. **Warning duration** is the warning phase length. **Lethal duration** is the active phase length. **Repeat hotspot** enables **Respawn delay**, measured from the end of lethality to the next warning.
- **Ranges and decimals** — Set equal Min and Max values for fixed timing or different values to sample a range. Max must be at least Min. First warning and respawn delays can be 0. Warning and lethal durations must each be at least 0.05 seconds. The respawn delay can be shorter than the warning and lethal durations because it starts afterward. Timing and size fields accept decimals. Press **Enter** or leave the field to commit.
- **Group editing and removal** — Select several hotspots to change their shared size, timing, or repeat fields. Turn off repeat for one activation per run. Use **Remove hotspot** or **Backspace** to delete a selected hotspot.

## Bot Guide

### Passive Heuristic

A basic, heuristic-driven bot with survival instincts and rudimentary autonomy. It patrols, looks ahead for collisions, and turns when it sees a safer route. Use **Passive Target Practice** in **Pack 2** to practice hunting three targets around obstacles. Try cutting off their routes while staying clear of their centerlines.

Bots follow the same turn limits as players with zero added input latency or jitter. The map's speed multiplier also applies to them. Each bot has its own respawn timer, so the session can continue when every target is down.

### Place and configure a bot

Choose **Place Bot**, then **Passive Heuristic**. The editor finds a clear location and selects the spawn marker automatically. Drag it or edit its coordinates. Use the rotation handle or **Starting direction** to change its heading. Select existing markers on the map or from the **Bot** menu.

- **Spawn mode** — Both modes start at the authored marker. **Fixed** returns the bot to that position and heading when clear. **Random** picks a clear position and heading on each respawn.
- **Respawn delay (s)** — Sets how long that bot waits after crashing. New bots default to 3 seconds. A blocked fixed spawn can extend the wait.
- **Bot starting score** — Sets the bot's body size for every life. New bots default to 0. A map can contain up to eight bots.
- **Delete bot** — Remove the selected marker with the inspector button or **Backspace**. Bot definitions are included in the map JSON.

## ScreenCam

Open **ScreenCam Settings** beside **Docs**. Use **Enable ScreenCam** to turn the shortcuts on or off. Pick **1280 × 720**, **1920 × 1080**, or **3840 × 2160**. The default is 1920 × 1080.

- **1 — Download current visible screen.** Captures the gameplay camera view at the moment of capture, including pan and zoom in post-run review.
- **2 — Download current map state.** Fits the full arena into the PNG and draws the current player, bots, and arena state at that moment.

Both save a PNG through the browser using the current display mode and color settings. Both omit HUD controls, stats, countdown digits, and diagnostics.

## Map packs, folders, and backups

### Built-in practice maps

- **Pack 1** — **4-Direction Wall Stake Trace**, **Corridor Navigation 1**, **Small Canvas, Fast Line**, and **Hotspot Grid**. Practice tight tracing, routing to a goal, high-score movement, and avoiding staggered hazards.
- **Pack 2** — **Passive Target Practice**, **P-Turn**, **Hug Boostable Body**, and **Layered Gourd, Guarded Exit**. Practice hunting, escaping tight dead ends, following another snake's body, and surviving a layered route.

### Organize and share maps

- **Star** a map to move it above unstarred maps in the same list. Choose **Move** on its card to move it to another folder or the root library. **New folder** creates a top-level folder. **New subfolder** adds a child folder. Use **Folder settings** to rename a folder, set its parent, or remove it. Removing a folder moves its maps and child folders up one level.
- **JSON** on a map card opens the saved definition. Use **Copy JSON** or **Download JSON** to share it. **Import map** accepts an uploaded JSON file or pasted JSON and creates a new map in the library. A map definition includes authored descriptions and obstacle colors. The library backup also carries personal bests, stars, and per-map Colors settings.
- **Delete** asks for confirmation and removes that local map and its saved record.

### Save and restore the whole library

The library belongs to the current browser profile and website origin. Switching browser profiles, hostnames, or ports can open a separate library. **Export library** downloads the current maps, folder tree, stars, personal bests, and colors in one JSON backup. **Import library** adds backups to the current library. A conflicting map ID is imported as a separate copy. Use library export and import to transfer your saved work between browsers or between localhost and the published page.
