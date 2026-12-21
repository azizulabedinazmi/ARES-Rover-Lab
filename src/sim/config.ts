// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
/** Display name. Change it here and in index.html to rebrand the lab. */
export const APP_NAME = 'ARES Rover Lab'
export const AUTHOR = 'Azizul Abedin Azmi'
export const AUTHOR_URL = 'https://azizulabedinazmi.dev'

/** Side length of the drivable site in metres (centered on the origin). */
export const SITE_SIZE = 260
/** Planner grid resolution (cells per side). */
export const GRID = 160
export const CELL = SITE_SIZE / GRID
/** Rendered terrain extends past the drivable site so the horizon has canyon walls. */
export const WORLD_SIZE = 520

/** Rover geometry and limits (scaled up for a readable simulation). */
export const ROVER = {
  halfWidth: 1.5,
  halfLength: 1.6,
  wheelBase: 1.15,
  track: 1.12,
  wheelRadius: 0.36,
  clearance: 0.75,
  maxSpeed: 2.2, // m/s at sim scale
  maxYawRate: 0.9, // rad/s
  maxSlopeDeg: 24, // impassable above this
  cautionSlopeDeg: 14,
  mastHeight: 2.05,
}

/** Margin kept between the rover hull and any rock, in metres. */
export const ROCK_MARGIN = 0.55
