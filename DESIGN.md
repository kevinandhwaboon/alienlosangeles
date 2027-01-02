# SALTLINE: game design document

*Working title. Rename it freely.*

A single-player, squad-based shooter seen from an angled top-down camera. You are the Team Leader of a Marine fire team, leading three AI squadmates through an alien landing in Los Angeles. It runs in a web browser from GitHub Pages and is tuned for the ROG Xbox Ally.

**How to read this doc**

- "Must" means a requirement. Everything else is a strong default.
- Numbers are starting values to tune in the sandbox, not final balance. Keep them in data files.
- Build in milestone order (section 13). Do not start a milestone until the previous one meets its "done when" list.

---

## 1. Pillars

1. **You are part of a squad.** The squad must be useful without babysitting, but the player should decide the fight.
2. **Fast shooting, smart winning.** Shooting feels like an arcade twin-stick game. Suppressing and flanking are the efficient way to win.
3. **Every unit reads at a glance.** Shape, motion and light tell you who someone is and what they are about to do.
4. **Home ground.** Streets, bus stops, corner stores and freeways, with civilians in the middle of it.

### Originality rule

This is an original game with its own story, aliens, characters, missions and look. The repo and site are public, so this must hold for everything committed:

- No titles, characters, dialogue, scenes, footage, stills, audio or creature and weapon designs from any film or other game.
- No reference photos in the repo, even in unused folders.
- No Marine Corps emblem, seal or official logos. The camo is our own generated digital pattern.
- Record the source and license of every third-party asset in `CREDITS.md`.

### Not in scope

Multiplayer, accounts, a backend, purchases, mobile touch controls, squadmate swapping, and progression between missions.

---

## 2. Player experience

A typical minute: the squad stacks behind a parked car. Three aliens hold a bus stop. You place a hold order on a low wall, and the machine gunner pins the aliens from there. Their lights start to stutter. You sprint through an alley, come out behind them and put a short burst into a glowing core. The rifleman goes down during the push, so you throw smoke and the corpsman moves up.

| Item | Decision |
|---|---|
| Player role | Team Leader. Always the same role, with a loadout chosen before the mission |
| Squad | A fire team of four: the Team Leader, a machine gunner, a rifleman and a corpsman |
| Mission length | 10 to 15 minutes, with checkpoints |
| Between missions | Everyone returns. Nothing carries over |

---

## 3. Camera and controls

### Camera

- Real 3D scene, perspective camera, 30° field of view, pitched about 57° down. It does not rotate.
- Sit about 32 m from the focus point, which shows 20% more ground in every direction than the first build did. A Marine should be roughly 125 to 165 pixels tall at 1080p.
- Reinforcements must come in from off screen whenever one of their entrances is out of sight.
- The focus point must shift toward the aim direction, up to 4 m, so aliens ahead are not cut off at the top of the screen. Smooth it over about 0.25 s.
- Holding focus aim extends that shift to 7 m.
- Fade or cut away roofs, trees and walls that hide the player, a squadmate or an active enemy.

### Controls

| Action | Gamepad | Keyboard and mouse |
|---|---|---|
| Move | Left stick | WASD |
| Aim | Right stick | Mouse |
| Fire | Right trigger | Left click |
| Focus aim (tighter spread, slower walk) | Left trigger | Right click |
| Order: hold at aimed spot | D-pad up | Space |
| Order: follow me | D-pad down | F |
| Order: focus fire on aimed target | Right stick click | Q |
| Order: send help to the casualty nearest the aimed spot, again to call it off | D-pad right | H |
| Order: everyone resupply, while aiming at a crate | D-pad left | V |
| Machine gunner: suppress area | Hold Y, left stick up, let go | 1 |
| Rifleman: rocket | Hold Y, left stick to the rifleman | 2 |
| Corpsman: smoke | Hold Y, left stick to the corpsman | 3 |
| At low wire: crouch to get under | B | C |
| At a shut door: charge, kick or hammer (Extra Innings) | Look at it, then D-pad left, up or right | Look at it, then 1, 2 or 3 |
| At a shut door: go, once the squad is stacked | A | E |
| Throw a flashbang (Extra Innings, in place of smoke) | Left bumper, let go to throw | T, let go to throw |
| Throw frag, hold to throw further | Right bumper | G |
| Throw smoke, hold to throw further | Left bumper | T |
| Reload, or put a held grenade away | X | R |
| Interact, revive, drag, resupply, call for help when down | A (hold and stand still to revive, hold and walk to drag) | E |
| Crouch, press again to stand | B | C |
| Sprint | Left stick click | Shift |
| Pause | Menu | Esc |

- The game must switch input prompts automatically based on the last device used.
- Ability wheel: time slows to a quarter while it is open and the right stick still aims. Letting go sends the order to the aimed spot. Letting go with the left stick centred cancels.
- Sticks use a radial dead zone (start at 0.15) with an adjustable response curve.
- Gamepad gets light aim assist: slight slowdown over targets and a small pull within 4° of the aim line. It must be adjustable down to zero.
- Aim is a line that runs on from the muzzle, not a spot. Show it as a faint cone that covers exactly where the next shots can go, stops at walls, and fades with distance. Focus aim must visibly close it to almost a line, and the Marine brings the weapon up to the eye. Crouching tightens it slightly (×0.8). It turns the hot accent colour when a straight shot would hit an enemy.
- Show a small ground marker only for things that need a spot: thrown grenades and squad orders. For an order, that spot is where the aim ray meets the ground or a target.
- Throwing: the button starts the throw, which must read as pouch, pin, full shoulder coil and swing. The longer the button is held, the further it goes, along the aim direction. An arc and a landing ring must show the path from the press until it leaves the hand, and it must land where they say. A tap is a short toss.
- **Known risk:** the D-pad takes the left thumb off movement. It holds the squad orders, which are less urgent than abilities. Test it in the sandbox.

---

## 4. Combat rules

### Weapons and loadouts

| Weapon | Used by | Damage | Rounds/s | Magazine | Suppression per shot |
|---|---|---|---|---|---|
| Service rifle | Rifleman, player option | 20 | 10 | 30 | 2.5 |
| Carbine | Corpsman, player default | 18 | 11 | 30 | 2.5 |
| Light machine gun | Machine gunner | 18 | 12 | 100 | 5 |
| Scoped rifle | Player option | 90 | 1.1 | 10 | 15 |
| Shotgun | Player option | 9 × 12 pellets | 1.3 | 7 | 8 |

Player loadout: one primary, two frags, two smoke grenades, and one extra (two more frags or a spare ammo pouch).

- Bullets are fast tracers resolved by raycast. Alien bolts are slow, visible projectiles the player can dodge.
- **Friendly fire:** bullets never hurt friendlies or civilians. The player's own explosives do. Squadmates must not fire explosives when a friendly or civilian is in the blast area.
- **Ammo:** limited for everyone, with caches placed through each mission. A squadmate whose ammo, or whose grenades and ability uses, fall below 20% must go to the nearest safe crate alone, fill up and come back. With no crate in reach, a squadmate with plenty hands over a magazine. Aiming at a crate lights it up, and an order there sends everyone to fill up to 100%. Refilling must take time: hold Interact and each magazine, then each grenade, goes into its pouch one by one, about 5 s for a full load. Letting go early keeps what was taken.

### Cover

- Low cover blocks shots from the far side while a unit is crouched against it. A standing unit gets no protection from it. The player crouches with a button and must stay crouched while shooting. Shooting over cover leaves a unit exposed until 0.4 s after the last round, so cover is for waiting and reloading, not for free shots. Throwing and sprinting stand the player up. Aliens and squadmates crouch by themselves.
- High cover blocks everything.
- **No room to aim:** when a wall is closer than the muzzle, the weapon must point up (short weapons) or down (long ones) so it never clips, and it cannot fire until there is room. The room a weapon needs is its real length, so a carbine still fires about 0.2 m closer to a wall than a service rifle and about 0.4 m closer than a scoped rifle. That is what short weapons are for.
- **Taking cover:** let go of the stick, then push into a wall or an object again. The player puts their back to it and slides along it. Behind low cover they crouch and shoot over it. Near the corner of a tall wall, aiming past it (right stick, or right click) or firing leans them out, and letting go snaps them back within a quarter of a second. Moving the left stick while leant out ends it: they are out of cover until they take it again. Pulling away, sprinting, or pushing on past the end leaves cover.
- **Hit mark:** when the player's own shot or blast hurts an enemy, four short strokes around an open middle snap in at the point of impact, with a dry tick. Small on armor, larger on the core, larger and hot orange-red for a kill. Squadmates' hits never show one.
- **What is left behind:** spent shells and empty magazines fall, bounce and stay where they land for 3 minutes, then shrink away. They are only for looks and come from a fixed pool.
- Cars, barriers and planters are cover. Some light cover breaks under heavy weapons.

### Suppression

Suppression makes the squad tactics work, so it must be visible and reliable.

- Every combatant has a meter from 0 to 100. Hits and near misses within 1 m add the weapon's value.
- It starts draining at 20 per second once 0.75 s have passed without a new hit or near miss.
- At 70 a unit becomes **pinned**. It recovers below 30.
- Pinned units crouch, stop advancing and fire wildly (spread ×4). Squadmates and aliens follow the same rule. The player is never pinned, but gets screen-edge dust and wider spread.
- Targets: the machine gunner pins one Wader in about 1.2 s. One rifle takes about 3 s.

### Damage, casualties and revives

- The player has 100 health. Health regenerates to 50 after 5 s without damage, and medical supplies restore the rest.
- At zero health, a Marine goes **down** and bleeds out in 45 s. A visible ring counts down.
- **Corpsman revive:** 4 s. He picks the safest route, prefers casualties in cover, and asks for smoke when the casualty is exposed.
- A revive must show its steps: the helper kneels at the casualty's side, wraps a bandage, then gives a painkiller injection.
- **Getting up:** a revived Marine, the player included, sits up, gets to one knee and stands, over 1.3 s. They cannot move or shoot until they are up.
- **Nobody starts a revive alone.** Squadmates must only go when the player sends them, or calls for help while down. The corpsman goes if able, otherwise whoever is closest, at 8 s. Hold and follow orders call it off.
- **If the corpsman is down,** the player can revive anyone, including him. It takes 8 s. In survival, the player can also send another squadmate, at the same 8 s.
- **Drag:** the player can drag a casualty at 45% speed while firing a sidearm. The bleed-out timer pauses while dragging.
- **If the player goes down,** they can call the corpsman, who revives them while the squad covers. If the corpsman is also down or dead, the mission fails. A survival run ends only when nobody is left standing to help.
- A Marine who bleeds out is gone for the rest of that mission.
- Smoke blocks alien line of sight for 10 s. Aliens must not shoot into it. The squad's own fire is not affected.
- **Flashbangs** do no damage. They stun everyone within 5 m who is not behind a wall, aliens and Marines alike: 3.5 s for aliens, 2 s for squadmates, 1.6 s for the player. The rifleman carries two and throws them at groups of aliens by themselves, never with a Marine in range. The white screen can be turned down in the pause menu.

---

## 5. The squad

### Orders

Orders go to the whole squad. There is no individual selection.

- **Follow (default):** squadmates spread out around the player, 7 to 8 m from them and from each other where the ground allows. Each must take the nearest cover of their own and shift around it, or to the next one, to keep it between them and the nearest alien. They must stay there until the player is about to leave them off screen, and only then move up to new cover. They never run ahead of the player into new ground while moving up. They close up only for orders, a door, or to climb aboard something.
- **Hold at spot:** each squadmate claims the best cover within 6 m of the marker, facing the threat. This is how the player sets up a base of fire before flanking.
- **Focus fire:** everyone with a line of sight shoots the marked target for up to 6 s or until it dies.
- **Use ability:** one button per specialist. The squadmate must acknowledge in under 0.3 s and act, or say why not ("No shot!").

### Roles

| Role | Job | Ability | Uses | Silhouette from above |
|---|---|---|---|---|
| Team Leader (player) | Commands and flanks | Orders | n/a | Whip antenna over radio pack |
| Corpsman | Revives | Smoke | 3 | Largest pack, pale bedroll |
| Machine gunner | Pins enemies | Suppress an area for 5 s | 12 s cooldown | Ammo belt, bipod, hip pouches |
| Rifleman | Joins the player's flank | Rocket against heavy targets | 2 | Green tube across back |
| Breacher | Opens doors. Takes the machine gunner's place in Extra Innings | Breaching charge, kick or sledgehammer | 3 charges | Sledgehammer across the back, charge roll |

### Squad AI rules

- Never block the player. Step aside when the player walks into them.
- Never stand in the player's line of fire if another spot is available.
- On their own, squadmates should do about 35 to 45% of the squad's damage. They mostly hit armored fronts and create openings, and the player finishes fights. Tune this in the sandbox.
- They react to danger: leave blast areas, take cover when suppressed, and call out flankers.
- If stuck for 3 s, repath. If more than 25 m behind and off screen, teleport to the nearest safe point.
- Short text barks appear above squadmates: "Set!", "Moving!", "Man down!", "He's pinned, go!" Voice can come later.

Squad markers are colored ground rings in the role color, with a health arc. Gear itself stays realistic with no bright colors.

---

## 6. The enemy

### Fiction

A deep-sea colony organism that wears manufactured ceramic frames. Each body is many small creatures moving as one. They have no faces and no voices. They pass orders with pulses of light. Marines call the infantry "Waders" because they walked out of the surf.

### Wader (basic infantry)

About 2.3 m tall, humanoid, charcoal and ash grey. Split head made of two uneven upright blades with a slit of light between them. Heavy plates on the chest and left shoulder. A spiral-stocked coil gun held in both hands. A glowing core on its back between the shoulders.

| Stat | Value |
|---|---|
| Health | 100 |
| Walk / rush speed | 2.2 / 3.8 m/s (player walks 4.5, sprints 6.5) |
| Coil gun | One bolt about every 1.05 s, 25 damage, 18 m/s |
| Warning before each bolt | Muzzle glow swells for 0.6 s |

**Armor by direction** (angles measured from the way its body faces)

| Zone | Arc | Damage taken | Service rifle hits to kill |
|---|---|---|---|
| Armored front and left | From 60° on its right to 120° on its left (180° total) | ×0.35 | 15 (half a magazine) |
| Right flank | From 60° to 120° on its right (60°) | ×1 | 5 |
| Core | Rear 120° | ×2 | 3 |

Explosives ignore armor. Hits must look and sound different: grey sparks and a dull knock on armor, an amber burst and a crack on the core.

**States**

| State | Behavior | Tell |
|---|---|---|
| Ready | Holds cover, watches | Amber light pulses in sequence |
| Advance | Moves cover to cover while a partner fires | Steady stride, lights in rhythm |
| Fire | Stands or leans out and shoots | Fast pulse, muzzle swell |
| Pinned | Kneels behind its shoulder plates, fires wild | Lights stutter |
| Cut off | Sways, stops shooting, wanders for 6 s, then fights alone without teamwork | Pale, broken flicker |
| Dead | Falls face down | Dark. Remove the body after 20 s |

A Wader turns at 120° per second at most, and 40° per second while pinned. That gap is what makes flanking possible.

### Fire and maneuver

- Waders work in teams of two to four, split into two elements. One fires while the other moves. They swap every 2 to 3 s or when the movers reach cover.
- If the firing element is pinned, the moving element stops and takes over firing. The attack must visibly stall.
- Limit active shooters aiming at the player to three at a time.
- They try to flank only if the squad has stayed in one place for over 10 s.

### Later enemies (short specs)

**Signaler.** Slim frame, unarmed or lightly armed, stays 12 to 18 m behind its team. One tall single blade for a head and a ribbon of lights down the front. Links up to four Waders with visible light pulses. Linked Waders turn faster and coordinate. Killing it puts them all in the cut off state. It is worth a rocket.

**Anchor gun (heavy weapon crew).** A two-alien weapon, designed from scratch around its counterplay:

- One **anchor** kneels and grips a short tripod-like root that grows into the ground. One **feeder** stands behind and cranks a drum of glowing shells.
- It lobs slow, high shells that land in marked circles after 1.2 s. They destroy light cover.
- Kill the feeder: rate of fire drops by 70%. Kill the anchor: the weapon topples and must be re-rooted for 5 s by the survivor.
- To move, they uproot it and carry it between them on a sling pole, unable to shoot.
- It must look like neither a wheeled cart nor any film prop. Keep it squat, rooted and organic.

**As built** (High Tide). Shells fly high for 2.7 s rather than 1.2 s, because they reach anywhere on the map and the player has to get out of the ring. A filled ring marks the spot and a second ring closes in on it until the shell lands. The first salvos land wide and the later ones close. The crew is out of sight, so the smoke trails lead back to it, and after 28 s without a find the objective marker points the way. Shells never hurt aliens. They do not yet destroy cover, and the crew does not carry the gun to a new place.

**Breakwater (heavy vehicle).** A walking hull of pale plates, 10 m long, that climbs out of the surf on thick legs. Its lance burns a row of blasts across the ground, each marked before it lands. It cannot be destroyed. It is there to end the fight for the beach, and the camera shows its arrival, as it does the pier at the start.

---

## 7. Missions

### Camp Pendleton (the tutorial)

**Place:** a made-up range in the dry hills of Camp Pendleton, the day before High Tide. Our own signs only, no emblem or unit markings.

| Part | Teaches |
|---|---|
| Marks 1 and 2 | Walking, then sprinting |
| Firing line | Aim and fire at three boards, then focus aim at one further out, then reload |
| Low wire | Crouching. Nobody gets under it standing up. Then shooting from a crouch behind sandbags |
| Fire team | Hold, focus fire, the machine gunner's ability, follow |
| Obstacle course | Everything but the squad, alone and against the clock. **Checkpoint at start** |

**Rules**

- One thing at a time: each lesson shows only its own button, for the device in use. A lesson only counts when it is done the way it teaches. Otherwise the board comes up again and the instructor says why.
- Nobody can fail. Nothing shoots back.
- Every board drops with one hit from anything. Boards lie face down until they are wanted, so one that is up cannot be mistaken.
- Squadmates leave boards alone until they are told to shoot one.
- The course runs through a street, a house, low wire, a container yard, open ground and a sprint to the line, with 18 targets (one of them slides along a rail in the house and one in the open) and three blue boards of civilians. The clock starts at the line. A missed target costs 4 s and a blue board 5 s. Aim assist ignores blue boards.
- Final times earn Marksman, Sharpshooter or Expert. The best time is kept in the browser.
- The briefing can skip straight to the course. The title page puts the tutorial first until the course has been run once, and High Tide after that.

### Mission 1: Last Stop (first playable mission)

**Place:** an original, fictional layout inspired by Boyle Heights. Low storefronts, murals of our own design, power lines, a church courtyard, alleys. No real business names.

**Story:** a city bus is stranded four blocks inside the evacuation line. The driver kept nine passengers aboard and is calling on the bus radio.

| Beat | What happens | Teaches |
|---|---|---|
| 0. The ride in | A Humvee drives the squad up the road, they unload, and it backs away. About six seconds, and Interact skips it | Who is in the squad |
| 1. Drop-off | Walk up a quiet street. One Wader at a burned car | Moving, shooting, armor versus core |
| 2. Corner store | Three Waders hold an intersection | Hold order, suppress, flank through the alley |
| 3. Man down | A scripted ambush downs the rifleman | Corpsman, smoke, drag. **Checkpoint** |
| 4. The bus | Clear two teams around the bus. Ammo cache | Specialist abilities. **Checkpoint** |
| 5. The walk | Escort the driver and nine passengers three blocks | Protecting a moving group |
| 6. Landing zone | Hold a school football field for 3 minutes until two Hueys land, then load everyone | Everything together. **Checkpoint at start** |

**Civilians**

- They move as one group behind the squad, from safe point to safe point. The player calls them forward with Interact. Once a stretch is clear of aliens they can be called from anywhere. Before that, only from the next safe point, and pressing the button elsewhere says how many aliens are left and points at the nearest. After a minute with no aliens about and no call, a longer prompt and a radio line remind the player. They never wander into the open alone.
- They run with their arms flung out and flailing, and crouch under fire with their arms spread, ready to bolt. Their hands never go above the head while crouched, because that reads as surrender. Each has 60 health. Aliens prefer Marines as targets unless civilians are the only ones visible.
- If fewer than six of the ten civilians survive, the mission fails. The end screen shows how many made it out.

**Checkpoints** restore the squad as it was, with at least two magazines and one frag. Bled-out Marines stay lost until the mission is restarted. The last one is kept in the browser, so the briefing can offer to continue after the page is closed.

**As built.** The mission is its own page at `/last-stop/`. The squad does 1.45× its usual damage here, because it fights spread out, teams are two or three strong and only two Waders fire at once, to suit a squad of four. The walk only moves on once the aliens around a safe point are dead. In missions only the corpsman can be sent to a casualty. The helicopters do not leave while a Marine is down away from them. Purple smoke marks both landing spots from the start of the hold until they touch down, and the camera leans toward it for a few seconds as the hold begins. It is only a marker and blocks nobody's view. Each helicopter takes half the civilians and half the squad. The civilians climb in first, then the squad, then the player, and nobody can be hit once they have set off for the door. The helicopters then lift straight up, turn a quarter to the north and fly out side by side, and the camera backs off to show both. Each Huey has a gunner at both doors, who shoots at aliens on that side while it is low or on the ground. The field runs across the screen with American football lines and posts, drawn at half size. The ride in plays when the mission starts from the beginning, not from a checkpoint. If the Humvee model cannot be loaded, the squad starts on foot.

### High Tide (comes before Last Stop)

**Place:** the real Santa Monica waterfront and three real stops of the E Line, cut down to what a fight needs. Streets, landmarks and the order of stops are real. Distances are shortened, signs are our own plain lettering, and no agency or business logo appears.

**Story:** the day before the evacuation. Three objects from orbit have come down on the beach. Bravo, a second fire team of four, is already dug in below the pier.

| Beat | Where | What happens |
|---|---|---|
| 1. The drive in | Appian Way, by the pier | A wide look at the pier and its wheel, then the squad unloads. Interact skips it |
| 2. Three pods | The sand | Look into each one. All are empty |
| 3. Hold the beach | The sandbags | Three waves walk out of the surf. Anchor guns join in the second and third. **Checkpoint** |
| 4. The Breakwater | The surf line | A heavy vehicle comes ashore and kills Bravo. Nothing the squad has can stop it |
| 5. Retreat | Appian Way, Moomat Ahiko Way | Abandoned cars block both Humvees. Teo, a train operator, offers his train. **Checkpoint** |
| 6. Colorado Avenue | Ocean Avenue to Fourth Street | Fight up the street between the cars. **Checkpoint** |
| 7. Downtown Santa Monica | The end of the line | Teo gets into the cab and works the controls. Hold the platform until the train has power, then board. **Checkpoint** |
| 8. 26th Street/Bergamot | At street level | Aliens come from both sides, with an anchor gun to find. **Checkpoint** |
| 9. Culver City | On the viaduct | Clear the platform, then whoever comes up the stairs at both ends. **Checkpoint** |
| 10. Expo Park/SCU | A small fortified base | Aliens drop from the sky onto the roof of the second car, then swing in through its windows as the train passes the campus. Get off and behind the sandbags while the base opens fire, hold with it, then walk inside with Teo. Command mentions a stranded bus, which is Last Stop |

**Rules**

- Aliens in the water cannot be hit, and do not shoot, until they are on the sand.
- Bravo fights with the same squad AI under its own leader. It must ignore the player's orders, movement and aim: it picks its own sandbags and targets, and each Marine watches their own side. Nobody in it can be lost before the Breakwater arrives.
- Aliens come in groups of three or four. Every anchor gun has its crew of two and one guard, who leaves it to attack the squad.
- At Bergamot the gun must wait until the group before it has been thinned out.
- A growth across the rails stops the train at stops 8 and 9. It dies with the aliens around it.
- The train leaves once everyone is aboard. A Marine who is down when it leaves is carried on and treated on the way.
- The opening must show the coast north of the pier: the long pier, the coast road, the bluffs and the mountains.
- SCU is a university of our own. Its name, banners and buildings must not copy a real school's marks.
- The roof of the train stays on until every alien is inside, then fades.
- Teo cannot be hurt and aliens ignore him. The power-up does not start until he is at the controls.
- The guards at Expo Park fire only from their posts, and can hold the base without the squad.
- A card with the line's stops covers the change of place. Interact brings the train in sooner.

### Extra Innings (after Last Stop)

**Place:** Avoiders Stadium, a ballpark laid out like the real one in Elysian Park: a car park behind the gates, a concourse, service rooms under the stands, a visitors' locker room with its showers, which opens on the first base dugout, and a field with 330, 375 and 395 on the walls. Both dugouts and the low seats run parallel to the foul lines, with on-deck circles between them and the plate and the team's mark on the grass behind it. Nets part the lanes of the batting cage. Distances under the stands are shortened. The team, its lettering and every player on the posters are made up. No real club name, logo or portrait appears, and the posters are drawn in code. The team has its own mark, used wherever its name appears on a sign, a shirt or the grass: blue script with a baseball getting away to the left and its stripes behind it (`src/render/avoiders.ts`).

**Story:** the alien commander for this part of the city has shut itself in the visitors' locker room.

| Beat | Where | What happens |
|---|---|---|
| 1. Drop-off | Car park | The Humvee leaves the squad among the parked cars. Fight to the gates. **Checkpoint** |
| 2. Concourse | Food stands | A fight in the open, then a second group from the side |
| 3. Breach 1 | Security office | The first shut door. **Checkpoint** |
| 4. Trophy hall | Display cases and posters | A fight between the cases |
| 5. Breach 2 | Batting cage | Nets and machines. **Checkpoint** |
| 6. Service tunnel | Under the stands | A fight in a narrow space |
| 7. Breach 3 | Visitors' locker room | The commander and its guards. **Checkpoint** |
| 8. The beacon | Pitcher's mound | Out of the dugout, clear the guards, plant C4 and get clear |
| 9. Center field | Purple smoke | Hold for a minute until a Huey lands, then board |

**Doors**

- Looking at a shut door from within 12 m lists the ways in. Nothing can be picked while aliens on this side are awake.
- **Charge:** opens exactly on zero and stuns whoever is near it inside. Three carried. It also hurts anyone standing straight in front of the door on this side.
- **Kick:** nothing to set up, but the door may hold for one or two tries.
- **Sledgehammer:** always opens on the second blow. The room hears the first.
- The squad stacks up on both sides and waits. The player says go, and a count of three starts. The player throws the flashbang: let go as the door opens and it lands a few metres inside, let go early and it bounces off the door.
- What is behind a door must stay unknown until it opens: the room is dark, no marker points into it, and its aliens are only placed then, from one of three layouts. The showers stay dark until someone looks in, and a guard may be waiting there. Once one alien is left in a room, the marker points to it.
- Without the breacher, the others can only kick.

**As built.** Its own page at `/extra-innings/`. The squad for a mission is the `roster` in its data file. The squad does 1.6 times its usual damage and the corpsman brings everyone back to 80 health between fights. Every group has one more alien than first built, at the owner's request: four or five behind each door, three or four to a wave during the hold. The commander has more health, is harder to stun and has its health shown at the top. Setting the C4 takes 4.5 s of holding Interact, and the squad runs for second base by itself once it is live.

### Later missions (concepts)

- **Mission 2: Hillside.** Reach a Coast Guard signals technician hiding in a hillside suburb. She has worked out how the light signals are ordered. Introduces the signaler.
- **Mission 3: Interchange.** Hold a jammed freeway interchange while families cross to the far side on foot. Uses the anchor gun, which High Tide introduces.
- **Survival mode.** Moved ahead of the missions at the owner's request. One arena at `/survival/`, endless waves, short resupply breaks. Each wave is larger, lets more Waders shoot at once and shortens their pauses. Mixed units join when they exist. The full squad starts every run, and anyone who bleeds out is gone until the next run. Local high score.

---

## 8. Sandbox (required test environment)

The sandbox is its own page on the site:

```
https://<user>.github.io/<repo>/            → title page
https://<user>.github.io/<repo>/camp-pendleton/ → the tutorial
https://<user>.github.io/<repo>/high-tide/  → High Tide
https://<user>.github.io/<repo>/last-stop/  → mission 1
https://<user>.github.io/<repo>/survival/   → survival
https://<user>.github.io/<repo>/sandbox/    → sandbox
```

It must be a real page (`sandbox/index.html` in the build), so opening or refreshing the link directly works on GitHub Pages without redirect tricks. It is public to anyone with the link, so put nothing private in it.

**It must run the same game code as the missions.** The sandbox is only a different level plus a debug panel. Never fork combat, AI or unit logic for it.

### On load

With no setup, the page spawns the player, the full squad and three Waders 18 m away in a small street arena (40 × 40 m) containing:

- Two parked cars, four low barriers, one alley, one enterable building, one open stretch with no cover
- An ammo cache
- Distance marks on the ground every 5 m

### Debug panel

Opens with the backtick key or the View button. It must work with a gamepad as well as a mouse, because most testing happens on the Ally. Opening it pauses the game, with an option to keep running.

| Group | Controls |
|---|---|
| Spawn | Pick unit and count (1 to 12), then place at the aimed point. Remove one, or clear all enemies |
| Squad | Toggle each squadmate. Down, revive or heal any of them. Reset squad |
| Enemy | Freeze AI. Hold fire. Force any state from section 6 |
| Player | No damage, unlimited ammo, loadout picker |
| Time | Pause, single step, 0.25×, 0.5×, 1×, 2× |
| Overlays | Armor arcs, suppression meters, health, AI state and current goal, cover points, paths, lines of sight, hit boxes |
| Camera | Distance, pitch, look-ahead amount |
| Tuning | Live sliders for the values in the data files, with "Copy as JSON" |
| Performance | Frame rate, frame time (average and worst 1%), draw calls, triangles, unit count |

### Presets

Each preset is one click and also a link, such as `/sandbox/?preset=flank`.

| Preset | Setup | Used to check |
|---|---|---|
| `default` | Squad versus three Waders | General feel |
| `range` | Frozen Waders facing front, right side and back | Damage by direction |
| `flank` | One pinned Wader, squad holding, player free | Suppress and flank loop |
| `casualty` | Rifleman down in the open, two Waders firing | Corpsman, smoke, drag |
| `bounding` | Four Waders attacking from 25 m | Fire and maneuver |
| `escort` | Ten civilians, two safe points, light contact | Civilian movement |
| `stress` | Squad, 24 Waders, smoke, grenades | Performance |

Accept `?seed=123` as well, so a bug can be replayed with the same random numbers.

---

## 9. Art direction

**Stylized-gritty.** Believable shapes and gear, simplified surfaces, strong late-afternoon light. Dust, haze and smoke give depth.

| Side | Colors | Shape language | Motion |
|---|---|---|---|
| Marines | Desert tan and coyote brown | Human, bulky vests and packs | Quick, crouched |
| Aliens | Charcoal, slate, ash. Small amber lights only | Tall, lopsided, split head | Heavy, even, deliberate |
| Los Angeles | Sun-bleached concrete, faded paint, dusty green | Low, wide, cluttered | Palms, papers, smoke |

- Aliens are grey on grey streets, so give them a faint cool edge light and keep their contact shadows strong. Test against concrete and in smoke.
- Amber is reserved for aliens and their weapons. Do not use it for the interface or street lights near fights.
- Marine kit is mid-2000s line infantry: covered helmets, bulky coyote vests, sleeves down, loose trousers over tan boots. No operator gear.
- Pouches and straps vanish at game distance. Spend detail on helmets, packs, shoulders and weapons.

### Reference models

Two working studies are included in `reference/`:

- `marine-study.html`: all six Marines with ready, move, fire and down poses
- `wader-study.html`: the Wader in all six states, plus a demo firefight

They are code-built Three.js models. **Use them as placeholder art from day one.** Move the unit builders and pose functions (`marine()`, `pose()`, `wader()`, `poseW()`) into modules instead of rewriting them. They load Three.js from a CDN and need an internet connection to open.

### Blender pipeline (milestone 6)

1. Rebuild each unit in Blender from the study's proportions. Script the hard-surface parts with Python. Sculpt or hand-fix cloth, hands and the alien's organic parts.
2. One shared skeleton for Marines, one for aliens.
3. Export `.glb` with compressed textures. Target 6,000 to 8,000 triangles per unit and one or two materials.
4. Clips per unit: idle, walk, run, strafe, fire, reload, crouch, hit, down, revive, die. Aliens also need pinned and cut off.
5. Keep `.blend` files in `art/`, outside the deployed site.

**As built.** The Humvee is the first Blender model, made ahead of the milestone at the owner's request. `art/humvee.py` builds all of it, bakes one 1024 texture, and writes `art/humvee.blend` and `src/assets/humvee.glb`. It has about 14,000 triangles because it fills the screen during the ride in. It carries no unit markings.

---

## 10. Interface and sound

**Interface.** Keep the center clear. Bottom left: health and ammo. Bottom right: ability icons with uses and cooldowns. Top: objective. Squad status as small role icons with health. Screen-edge arrows for downed Marines, civilians and the objective. All text must be readable on a 7-inch 1080p screen: at least 24 px at 1080p.

**Accessibility.** Remappable controls, aim assist strength, screen shake and flash toggles, hold or toggle for aim and sprint, and icons as well as colors for roles and states.

**Sound.** Different weapon sounds per role, so players can hear when the machine gunner is firing. Aliens make low clicks and hums that speed up before a shot. A distinct sound for core hits and for "pinned." Browsers block audio until the player presses something, so start it from the title screen.

---

## 11. Technical plan

### Stack

| Area | Choice |
|---|---|
| Language and build | TypeScript (strict) and Vite, with two HTML entry points: game and sandbox |
| Rendering | Three.js with WebGL 2. The studies use version 0.160.0. Upgrade once, early, and check that they still look right |
| Movement and hits | Own simple 2D collision on the ground plane (circles against boxes) plus raycasts. No physics engine at first |
| Pathfinding | A* on a 0.5 m grid with hand-placed cover points |
| Tests | Vitest for game rules, Playwright for a sandbox smoke test |
| Hosting | GitHub Actions builds and deploys to GitHub Pages on each push to `main` |

Vite's `base` must be set to `/<repo>/`, and all asset paths must respect it. Most broken GitHub Pages sites come from this.

### Structure

```
index.html               game entry
camp-pendleton/index.html the tutorial entry
high-tide/index.html     High Tide entry
extra-innings/index.html Extra Innings entry
sandbox/index.html       sandbox entry
src/
  core/                  loop, input, seeded random, events
  sim/                   units, weapons, suppression, casualties, projectiles
  ai/                    squad, wader, teams, pathfinding, cover
  render/                scene, camera, unit views, effects
  units/                 marine and wader builders moved from reference/
  levels/                arena and missions as data
  ui/                    HUD, menus, prompts
  debug/                 sandbox panel and overlays
  data/                  weapons.json, units.json, squad.json, camera.json
tests/
reference/               the two studies, never deployed
```

### Rules for the code

- Keep the simulation separate from rendering. `sim/` and `ai/` must run without a browser so tests can play out fights.
- Run the simulation at a fixed 60 steps per second and interpolate the visuals, so 120 Hz screens look smooth.
- All randomness in the simulation goes through the seeded generator.
- No tuning numbers in code. They live in `src/data/`.
- Reuse bullets, bolts, effects and bodies from pools.

### Tests to write early

- Service rifle kills a Wader in 15 front hits, 5 right-flank hits and 3 core hits.
- Zone edges: hits at 59°, 61°, 119° and 121° on each side land in the right armor zone.
- Machine gun pins a Wader in 1.0 to 1.5 s, and it recovers after fire stops.
- Bleed-out takes 45 s and pauses while dragging. Corpsman revive takes 4 s, player revive takes 8 s.
- The mission fails when the player goes down with no working corpsman.
- Bullets never damage friendlies or civilians. The player's frags do.
- Playwright opens `/sandbox/`, waits for the first frame, and finds no console errors and the expected units.

---

## 12. ROG Xbox Ally and performance

It is a Windows handheld with a 7-inch 1080p, 120 Hz screen. Play in Edge or Chrome, full screen. The two Ally versions differ a lot in power, so confirm which one is being used and treat that as the target.

- **Target:** steady 60 frames per second at 1080p. 120 is a bonus. Frame pacing matters more than peaks.
- **Budgets on screen:** under 300 draw calls and under 500,000 triangles, shadows included. One shadow-casting light.
- **Pixels count more than triangles on the Ally.** The street is drawn after everything standing on it and the plain ground last, so nothing is shaded twice. The street uses the cheap matte material.
- **Even frames beat fast frames.** Everything the graphics card needs is prepared before play (`GameView.warm`). When a screen faster than 95 Hz cannot be fed every refresh, every second one is used. If that is still too much, the 3D picture is drawn smaller (`src/core/pacing.ts`).
- **Frame rate display.** In the pause menu of every mode. View toggles it too, except in the sandbox, where View opens the panel.
- **For scale:** the study firefight with six Marines and four Waders reached about 260 draw calls and 380,000 triangles, with almost no scenery. The study models are fine for early milestones but too heavy for the final game.
- Lower the render resolution automatically when frames run slow (down to 70%), keeping the interface sharp.
- Quality presets: Low, Medium, High. Pick one at first run from a short measurement.
- **Controls:** use the browser Gamepad API with the standard mapping. The browser sees the pad only after a button is pressed, so show "Press any button" on the title screen. If the Ally is in its desktop control mode, sticks act as a mouse, so show a hint when no gamepad is found.
- Full screen and audio both need a button press or click to start.
- Rumble is optional. Check that it is supported before using it.

---

## 13. Milestones

**M0. Live site.** Project setup, deploy pipeline, title page, empty sandbox page.
*Done when:* a push to `main` updates both URLs, and refreshing `/sandbox/` works.

**M1. Move and shoot.** Arena, camera, gamepad and keyboard controls, player Marine, frozen Waders, weapons, armor zones, `range` preset, basic debug panel.
*Done when:* the damage tests pass and it holds 60 fps on the Ally with full gamepad play.

**M2. One real enemy.** Wader AI, bolts, cover, suppression, all six states, overlays.
*Done when:* fighting one Wader is fun alone, and pinning then flanking is clearly the fastest way to win.

**M3. The squad.** Three squadmates, five orders, abilities, casualties, revives, drag. `flank` and `casualty` presets.
*Done when:* a hold order plus a flank beats three Waders without micromanaging, and nobody blocks the player.

**M4. Enemy teamwork.** Fire and maneuver, shooter limit, `bounding` and `stress` presets.
*Done when:* pinning the firing element visibly stalls the attack, and `stress` stays above 50 fps on the Ally.

**M5. Mission 1.** Last Stop from start to finish with placeholder art, civilians, checkpoints, Huey pickup, HUD, menus.
*Done when:* a new player can finish it in 10 to 15 minutes without instructions from you.

**High Tide.** Built ahead of mission 2 at the owner's request, with the anchor gun and the Breakwater.
*Done when:* a new player can hold the beach, find every anchor gun from its shells alone, and ride to Expo Park in 10 to 15 minutes.

**Camp Pendleton.** The tutorial, built at the owner's request.
*Done when:* a new player learns every basic control from the prompts alone and finishes the obstacle course in about five minutes.

**Extra Innings.** Built at the owner's request, with the breacher and doors.
*Done when:* a new player understands the three ways in at the first door, lands a flashbang through the second, and flies out in 10 to 15 minutes.

**M6. Art and sound pass.** Blender units, animation, effects, audio, lighting, performance pass.

**M7 and beyond.** Signaler, missions 2 and 3, survival mode.

**The decision point is the end of M3.** If the squad loop is not fun in the sandbox with placeholder art, fix it there before building any mission.

---

## 14. Risks and open questions

| Risk | Plan |
|---|---|
| Squad feels useless or steals the fight | Measure damage share in the sandbox. Aim for 35 to 45% |
| D-pad orders interrupt movement | Test in play. Abilities go on a wheel |
| Grey aliens vanish against concrete | Edge light, shadows and amber lights. Check every new area |
| Civilians become annoying | Move as one group between safe points, only when called |
| Losing the corpsman starts a losing spiral | Drag, smoke and player revive. Watch it in playtests |
| Organic Blender modeling is slow | Keep the code-built models until the game is fun |

**To decide later**

- Final name
- Whether the player can carry the machine gunner's weapon if he is lost
- Difficulty levels
- Voice lines or text only

---

## 15. First prompt for Claude Code

> Read DESIGN.md and open both files in reference/. Build milestone M0 only. Set up Vite with TypeScript, two HTML entry points (game and /sandbox/), and a GitHub Actions workflow that deploys to GitHub Pages. Ask me for the repo name so the base path is right. Write a short CLAUDE.md with the originality rule, the code rules from section 11 and the commands to run, test and build. When M0's "done when" list passes, stop and show me.
