import { useEffect, useRef } from 'react';

const controls = [
  {title:'ScreenCam during a run', rows:[
    [['1'],'Download the current gameplay view as a PNG.'],
    [['2'],'Download the entire arena in its current gameplay state as a PNG.'],
  ]},
  {title:'During a run', rows:[
    [['↑','←','↓','→'],'or',['W','A','S','D'],'Steer. The snake moves forward automatically.'],
    [['Shift'],'Hold to boost.'],
    [['X'],'Cycle Snake, Snake + X-Ray, and X-Ray Only. Also works in the map editor.'],
    [['I'],'Open or close Diagnostics.'],
    [['M'],'Return to Maps. In Freestyle, confirm to end the session.'],
  ]},
  {title:'After a run', rows:[
    [['Enter'],'Respawn. In Freestyle, the current arena and bots carry on.'],
    [['R'],'Reset the camera view.'],
    [['E'],'Edit the current map.'],
    [['P'],'Open Player settings for this map.'],
    [['C'],'Open the map’s color settings.'],
  ]},
  {title:'While editing', rows:[
    [['Backspace'],'or',['Delete'],'Remove selected objects. In Draw trace, remove the last vertex.'],
    [['Space'],'Add a vertex in Draw trace, or finish recording in Play to Create Trace.'],
  ]},
] as const;

export function TrainerDocs({onClose}:{onClose:()=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal()},[]);
  const close = () => {
    dialog.current?.close();
    onClose();
  };

  return <dialog ref={dialog} className="modal appearance trainer-docs" aria-labelledby="docs-title"
    onCancel={event=>{event.preventDefault();close()}}>
    <div className="docs-header">
      <h2 id="docs-title">PLTrainer Docs</h2>
      <button type="button" className="side-brackets" onClick={close} autoFocus>Close</button>
    </div>
    <div className="docs-content" tabIndex={0} aria-label="Trainer guide" role="region">
      <section>
        <h3>Getting started</h3>
        <p>Select a map to preview it, then choose <strong>Play</strong>. <strong>Pre-Built Maps</strong> includes six maps with practice for all four gamemodes. Scroll to zoom and drag to pan in the map preview, editor, or end-of-run view. In the editor, drag empty space to pan.</p>
      </section>
      <section>
        <h3>Controls</h3>
        {controls.map(({title,rows})=><div className="docs-control-group" key={title}>
          <h4>{title}</h4>
          <dl className="docs-keys">
            {rows.map(row=>{
              const [keys,action,alternate,steering] = row;
              return <div key={keys[0]}>
                <dt>{keys.map(key=><kbd key={key}>{key}</kbd>)}
                  {alternate && <> <span>{action}</span> {alternate.map(key=><kbd key={key}>{key}</kbd>)}</>}
                </dt>
                <dd>{steering ?? action}</dd>
              </div>;
            })}
          </dl>
        </div>)}
      </section>
      <section>
        <h3>Gamemodes</h3>
        <dl className="docs-modes">
          <dt>Freestyle</dt><dd>Practice in a continuous arena. Bots keep moving and respawning while you inspect the arena after a crash. Your last body remains visible for inspection until you respawn. Press Enter to respawn when you’re ready, or confirm Maps to end the session.</dd>
          <dt>Navigation</dt><dd>Reach the goal to verify the map.</dd>
          <dt>Tracer</dt><dd>Follow the target path in order and enter the end box. Live accuracy grades your progress so far. The final score includes the full target, and difficulty sets how much deviation is allowed. After the run, compare your path with the target.</dd>
          <dt>Survival</dt><dd>Stay alive as long as you can. A hotspot’s warning expands until the zone becomes lethal on head contact.</dd>
        </dl>
      </section>
      <section>
        <h3>Player settings</h3>
        <p>Set each map’s starting score, extra latency, speed multiplier, countdown, and player layer. Starting score sets the snake’s target length and starting camera zoom. The snake grows forward from its spawn. Player layer controls where your snake is drawn relative to obstacles.</p>
        <p>In Freestyle, <strong>Respawn mode</strong> controls where you re-enter after a crash. Fixed uses the authored player spawn and waits if it’s blocked. Random chooses a clear location and heading. Your first life starts at the authored spawn. The map countdown also applies when you respawn.</p>
      </section>
      <section>
        <h3>Boost and collision</h3>
        <p>Travel alongside a boostable surface to build speed. The sparks indicate active rubbing, and the speed boost can linger after they disappear. Dashed wall borders and white dashes on snake segments identify non-boostable objects.</p>
        <p>Hold <kbd>Shift</kbd> for the strongest rubbing rate. Food and eating are temporarily paused in play. Saved maps still store food placements.</p>
        <p>Walls are solid. Your head collides with a snake segment only when it reaches the centerline, so visible bodies can overlap without a crash. Use <kbd>X</kbd> to inspect centerlines.</p>
      </section>
      <section>
        <h3>Bot Guide</h3>
        <h4>Passive Heuristic</h4>
        <p>A basic, heuristic-driven bot with survival instincts and rudimentary autonomy. It’s a good target for practicing hunting in different scenarios. It patrols, looks ahead for collisions, and turns away from obstacles and other snakes when it sees an escape.</p>
        <p>Start with <strong>Passive Target Practice</strong> in <strong>Pre-Built Maps</strong>. Three bots patrol among walls and snake segments. Try cutting off their escape routes with your body while avoiding their centerlines.</p>
        <p>Bots follow the same turn limits as players, with zero added latency or jitter. The map’s speed multiplier also applies to bots. They gain speed by rubbing alongside boostable surfaces. Each bot respawns on its own timer, so the run continues even when all bots are down.</p>
        <h4>Defensive/Looper</h4>
        <p>Builds an opening and pulls in alongside its live tail as it approaches full length. It checks that nearby opponents are outside before it seals. It follows the corners of its live trail and can widen the loop when the tail clears a corner. It checks nearby opponents’ possible cuts and can leave the loop to escape and rebuild. Try <strong>Defensive Looper Practice</strong> to hunt a 4,000-point looper across repeated Freestyle respawns.</p>
      </section>
      <section>
        <h3>Map editor</h3>
        <ul>
          <li>Shift-click to add or remove objects or the spawn marker from the selection. Right-drag to draw a selection box. Drag a selected item to move the group, or use the sidebar to edit properties the selection shares. In Tracer, moving or rotating the spawn with a group carries the target route with it.</li>
          <li>Click the title to rename the map. Use the toolbar to choose a gamemode. Confirming a gamemode change removes the previous mode’s unique elements. Use <strong>Undo</strong> to reverse the last draft edit.</li>
          <li>Drag the round rotation handle to rotate a selected wall, snake segment, Navigation goal, bot, or group in 90° steps. Groups rotate around their shared center. Use the square handles to resize an object that supports resizing. Right-click a wall, snake segment, hotspot, bot, or Navigation goal to copy it, then right-click empty space to paste. For groups, use <strong>Copy selection</strong> in the sidebar.</li>
          <li>Choose <strong>Place Obstacle</strong> to add a wall or snake segment. The editor selects it so you can move, resize, or rotate it.</li>
          <li>Hold <kbd>Alt</kbd> (<kbd>Option</kbd> on Mac) while dragging a snake segment to snap its endpoint to a matching perpendicular segment. Joined bodies render a square corner.</li>
          <li>Left-click the arena border or empty floor to show its resize arrows. Drag an arrow to move that edge. You can shrink the arena up to the objects and spawn points it contains.</li>
          <li>In Tracer, use <strong>Draw trace</strong> to place cardinal corners or <strong>Play to Create Trace</strong> to record a route. Recording starts after a three-second countdown, and the tail stays at the spawn as the route grows. Finish with <kbd>Space</kbd> and choose <strong>Confirm</strong> to use the route.</li>
          <li>Choose <strong>Place Bot</strong>, then pick a bot type. The editor places and selects the bot. Drag the marker to move it or use the rotation handle to set the starting direction. Fixed bots return to their marker when it is clear. Random bots start at the marker and pick a new location and heading after each crash. <strong>Respawn delay</strong> sets the wait after death in seconds.</li>
          <li>In Survival, a hotspot warns, becomes lethal, then waits out its respawn delay before the next warning. Timing ranges let each duration vary between activations.</li>
          <li><strong>Visual</strong> edits arena elements. <strong>JSON</strong> edits the whole map. Walls and snake segments use 0°, 90°, 180°, or 270°. Choose <strong>Apply JSON to draft</strong> after editing JSON, then <strong>Save map</strong> to keep your changes.</li>
        </ul>
      </section>
      <section>
        <h3>Maps and backups</h3>
        <p>Star maps to pin them above unstarred maps in the same list. Use <strong>Move</strong> to place a map in a folder. Use <strong>New subfolder</strong> inside a folder, or change its parent in <strong>Folder settings</strong>. Removing a folder moves its maps and subfolders up one level.</p>
        <p>Share an individual map with <strong>JSON</strong> and bring it in with <strong>Import map</strong>.</p>
        <p>Use <strong>Edit Description</strong> beside the map name in the editor. Saved descriptions open from the information icon in the map library.</p>
        <p>Select walls or snake segments in the editor to set their colors. Select several objects to change the colors they share in one edit.</p>
        <p>Your library is saved to this site in your current browser profile. <strong>Export library</strong> backs up maps, folders, personal bests, stars, and colors. <strong>Import library</strong> adds a backup to the current library, including when you switch browsers or site addresses.</p>
      </section>
      <section>
        <h3>ScreenCam Settings</h3>
        <p>Open <strong>ScreenCam Settings</strong> beside Docs to change PNG resolution or turn off the shortcuts. Both captures include your snake and hide the HUD.</p>
      </section>
    </div>
  </dialog>;
}
