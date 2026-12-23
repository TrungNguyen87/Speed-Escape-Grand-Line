/** Track geometry and physics tuning shared by the game, the level generator and the solver bot. */

export const TRACK_WIDTH = 14.4;
export const LANES = 6;
export const LANE_W = TRACK_WIDTH / LANES; // 2.4 units
export const CHUNK_LEN = 36; // world units = 100 blueprint "meters"
export const SLICES = 10; // WFC grid rows per chunk
export const SLICE_LEN = CHUNK_LEN / SLICES; // 3.6 units
export const METERS_PER_UNIT = 100 / CHUNK_LEN;

/** Fixed simulation step. The solver replays at exactly this rate, so its inputs reproduce in game. */
export const TICK = 1 / 60;

export const GRAVITY = 34;
export const FALL_GRAVITY_MULT = 1.35; // snappier descent
export const JUMP_CUT_MULT = 2.2; // releasing jump early shortens the hop
export const JUMP_VELOCITY = 13.4;
export const DOUBLE_JUMP_FACTOR = 0.93;
export const COYOTE_TIME = 0.11;
export const JUMP_BUFFER = 0.13;

export const PLAYER_RADIUS = 0.45;
export const STAND_HEIGHT = 1.6;
export const SLIDE_HEIGHT = 0.7;
export const SLIDE_TIME = 0.62;
export const DIVE_VELOCITY = -17;

export const CRUMBLE_DELAY = 0.45;
export const DEATH_Y = -4.5;
export const RAIL_LIMIT = TRACK_WIDTH * 0.5 - 0.6;

export const DASH_TIME = 0.45;
export const DASH_COOLDOWN = 3.0;
export const BOOST_TIME = 1.25;
export const CANNON_TIME = 1.25;
export const CANNON_SPEED = 52;
export const CANNON_HEIGHT = 4.6;
export const STUMBLE_TIME = 0.9;

/** Obstacle geometry, shared by collision and rendering so what you see is what hits you. */
export const LOW_BARRIER_H = 1.0;
export const HIGH_BEAM_BOTTOM = 1.2;
export const HIGH_BEAM_TOP = 2.6;
export const BARRICADE_H = 1.7;
export const GATE_HEIGHT = 3.3;
export const GATE_DEPTH = 0.7;
export const BLADE_Y = 1.18;
export const BLADE_HALF_THICK = 0.3;
export const BLADE_HUB_RADIUS = 0.72;
export const LASER_Y = 1.08;
export const LASER_HALF = 0.16;
export const SLASH_HEIGHT = 1.35;
export const SLASH_TRIGGER = 28;
export const SLASH_TRAVEL = 0.45; // units the slash advances per unit the runner advances
export const CURTAIN_HEIGHT = 6;
