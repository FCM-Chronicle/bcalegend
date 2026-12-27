/** Physical world constants (metric units: 1 unit = 1 meter) */
export const PITCH = {
  /** Playable grass width (X: -WIDTH/2 to +WIDTH/2) */
  WIDTH: 48,
  /** Playable grass length (Z: -26 goal line to +34 back) */
  MIN_Z: -26,
  MAX_Z: 34,
  /** Goal line sits at Z = -26, facing +Z */
  GOAL_LINE_Z: -26,
  /** Surrounding apron / grass skirt beyond chalk lines */
  APRON_MARGIN: 10,
  /** Penalty box (regulation proportions) */
  PENALTY_BOX_WIDTH: 40.32,
  PENALTY_BOX_DEPTH: 16.5,
  /** 6-yard goal area */
  GOAL_AREA_WIDTH: 18.32,
  GOAL_AREA_DEPTH: 5.5,
  /** Penalty spot distance from goal line */
  PENALTY_SPOT_DIST: 11,
  /** Penalty arc radius */
  PENALTY_ARC_RADIUS: 9.15,
} as const;

export const GOAL = {
  WIDTH: 7.32,
  HALF_WIDTH: 3.66,
  HEIGHT: 2.44,
  DEPTH: 2.25,
  POST_RADIUS: 0.065,
  LINE_Z: PITCH.GOAL_LINE_Z,
  BACK_Z: PITCH.GOAL_LINE_Z - 2.25,
} as const;

/** Regulation FIFA full-size match pitch (105m x 68m) */
export const MATCH_PITCH = {
  WIDTH: 68,
  HALF_WIDTH: 34,
  LENGTH: 105,
  HALF_LENGTH: 52.5,
  MIN_Z: -52.5, // North goal (Away goal — Home team attacks -Z)
  MAX_Z: 52.5,  // South goal (Home goal — Away team attacks +Z)
  PENALTY_BOX_WIDTH: 40.32,
  PENALTY_BOX_DEPTH: 16.5,
  GOAL_AREA_WIDTH: 18.32,
  GOAL_AREA_DEPTH: 5.5,
  PENALTY_SPOT_DIST: 11,
  PENALTY_ARC_RADIUS: 9.15,
  CENTER_CIRCLE_RADIUS: 9.15,
  APRON_MARGIN: 8,
  GOAL_DEPTH: 2.25,
} as const;

export const BALL = {
  /** Slightly enlarged from real 0.11m for crisp 1st-person readability */
  RADIUS: 0.145,
  /** Balanced gravity so shots travel in crisp, realistic arcs right into the net */
  GRAVITY: 15.4,
  GROUND_FRICTION: 1.12,
  AIR_DRAG: 0.18,
  RESTITUTION: 0.54,
  MIN_BOUNCE_VEL: 0.55,
  MAX_SPEED: 36,
  /** Distance from player center where ball counts as "in control" */
  CONTROL_RADIUS: 2.45,
  /** Distance from player center where player can kick with Spacebar / LMB */
  KICK_RADIUS: 3.45,
  /** Desired dribble offset directly ahead of player (tight realistic foot contact!) */
  DRIBBLE_LEAD: 0.58,
  DRIBBLE_LEAD_SPRINT: 0.84,
} as const;

export const PLAYER = {
  EYE_HEIGHT: 1.62,
  RADIUS: 0.42,
  WALK_SPEED: 5.6,
  SPRINT_SPEED: 8.6,
  ACCEL: 24,
  DECEL: 18,
  DRIBBLE_SPEED_FACTOR: 0.94,
  BASE_FOV: 74,
  SPRINT_FOV: 86,
  POSSESSION_FOV_DELTA: -3.0,
  KICK_FOV_PUNCH: 4.5,
  MAX_PITCH: Math.PI * 0.42,
  MIN_PITCH: -Math.PI * 0.46,
  STAMINA_DRAIN_PER_SEC: 0.45,
  STAMINA_REGEN_PER_SEC: 0.19,
  STAMINA_REGEN_MOVING_FACTOR: 0.28,
  EXHAUST_RECOVER_THRESHOLD: 0.28,
  TACKLE_STAMINA_COST: 0.12,
  TACKLE_COOLDOWN_SEC: 0.72,
} as const;

export const CONE = {
  BASE_HALF: 0.19,
  TOP_RADIUS: 0.035,
  BOTTOM_RADIUS: 0.155,
  HEIGHT: 0.42,
  COLLISION_RADIUS: 0.24,
  /** Horizontal distance from player within which a cone is marked "passed" */
  PASS_CHECK_RADIUS: 3.3,
} as const;

export const SHOT = {
  /** Hold shorter than this => crisp ground pass */
  PASS_THRESHOLD_SEC: 0.11,
  /** Fast responsive full-power charge (~0.32s hits the sweet spot!) */
  MAX_CHARGE_SEC: 0.48,
  PASS_SPEED: 22.8,
  PASS_LIFT: 0.28,
  LOFT_PASS_SPEED: 16.2,
  LOFT_PASS_LIFT: 4.9,
  LOFT_PASS_MIN_SPEED: 10.2,
  LOFT_PASS_MAX_SPEED: 22.0,
  LOFT_PASS_MIN_LIFT: 3.3,
  LOFT_PASS_MAX_LIFT: 6.8,
  MIN_SHOT_SPEED: 18.5,
  MAX_SHOT_SPEED: 30.0,
  BASE_SHOT_LIFT: 2.85,
  MAX_SHOT_LIFT: 6.45,
  KICK_COOLDOWN_SEC: 0.22,
} as const;

export const COLORS = {
  GRASS_DARK: '#2d7a36',
  GRASS_LIGHT: '#368a40',
  CHALK: '#f4f7f2',
  CONE_ORANGE: 0xff5a1f,
  CONE_YELLOW: 0xf7c623,
  CONE_BLUE: 0x2596ff,
  GOAL_POST: 0xf2f5f7,
  SKY_TOP: '#1f5ea8',
  SKY_MID: '#63a4de',
  SKY_HORIZON: '#f3d8b4',
  SUN_LIGHT: 0xfff0d4,
  FOG: 0xc9dceb,
} as const;
