/**
 * What gives each route its own look: the light, sky and ground by day and at dusk, the horizon, and (on Emberwood)
 * how the mountain changes on the way up. The trees are in trees.ts.
 */
import type { LandId } from '../game/routes';
import type { SkyTheme } from '../settings';
import type { EffectsLook } from './effects';
import { smooth } from './terrain';

export interface SceneLook {
  /** the sky from the top of the view down to the horizon */
  skyTop: string;
  skyMid: string;
  horizon: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  sun: string;
  sunI: number;
  /**
   * Where the sun stands, in degrees: round from +z toward +x, and up from the horizon. Low enough to be seen from the
   * saddle, but always above the mountain tops, wherever on the route you are (sky.test.ts), as nothing that far off
   * casts a shadow.
   */
  sunAz: number;
  sunEl: number;
  /** how strongly the sky glows round it, 0…1 */
  sunGlow: number;
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  /** grass beside the road, and higher up the hillsides */
  grass: string;
  high: string;
  /** a second color on this share of the ground (0…1), in patches */
  patch: string;
  patchShare: number;
  /** the flat land out to the horizon */
  plain: string;
  /** the grass right by the road, the gravel along its edge, and the earth where the ground is worn */
  shoulder: string;
  gravel: string;
  earth: string;
  road: string;
  line: string;
  /** the hills or mountains on the horizon */
  far: string;
  /** the side of the clouds in the sun, and the other */
  cloud: string;
  cloudShade: string;
  /** how much of the sky they cover: about 0.4 is a few, 0.6 most of it */
  cloudCover: number;
  /** the lighting effects of ultra graphics; without them, ultra looks the same as high */
  effects?: EffectsLook;
}

/** what stands on the horizon: round green hills, long bare ridges, snowy peaks, or ranges that are nearly lost in the haze */
export type HorizonKind = 'hills' | 'ridges' | 'peaks' | 'ranges';

export const CHARACTER: Record<LandId, { horizon: HorizonKind; /** forest at the foot, snow at the top */ alpine: boolean }> = {
  valley: { horizon: 'hills', alpine: false },
  rolling: { horizon: 'ridges', alpine: false },
  emberwood: { horizon: 'peaks', alpine: true },
  // no snow on these: Emberwood's is seen from everywhere, and it's the only one
  lake: { horizon: 'ranges', alpine: false },
  // it's only in the world, which has the lake's horizon
  jade: { horizon: 'ranges', alpine: false },
};

/*
 * An alpine route by height, where `up` is 0 at the lowest point of the road and 1 at the highest: autumn forest, then
 * evergreens, then bare ground with few trees, then snow.
 */
/** 0…1: how far evergreens have taken over from the autumn trees */
export const evergreen = (up: number) => Math.max(0, Math.min(1, (up - 0.45) / 0.2));
/** 0…1: how bare the ground is */
export const bareness = (up: number) => smooth((up - 0.46) / 0.28);
/** 0…1: how snowy it is */
export const snowiness = (up: number) => smooth((up - 0.7) / 0.18);
/** 0…1: how hard it snows: the first flakes fall on bare ground */
export const snowfall = (up: number) => smooth((up - 0.64) / 0.2);
/** the share of trees that still grow there: a thick forest up to the tree line, and only a few past it */
export const treeShare = (up: number) => 1 - 0.75 * smooth((up - 0.6) / 0.16);
/** how tall they grow, 1 = full height */
export const treeHeight = (up: number) => 1 - 0.4 * smooth((up - 0.6) / 0.4);
/** the share of the roadside grass that still grows there: the last of it pokes through the first snow */
export const grassShare = (up: number) => 1 - smooth((up - 0.45) / 0.53);
/** how tall that grass is, 1 = full height */
export const grassHeight = (up: number) => 1 - 0.5 * smooth((up - 0.5) / 0.4);
/** the share of its flowers, which stop well before it does */
export const flowerShare = (up: number) => 1 - smooth((up - 0.4) / 0.25);
/** fallen leaves lie up to here */
export const LEAVES_TO = 0.62;

const valleyGround = { gravel: '#a59c88', earth: '#8a6f4c', grass: '#5fae4c', high: '#4b9447', patch: '#93c95c', patchShare: 0.25, plain: '#69a659', shoulder: '#7da655', road: '#63676f', line: '#eceadf' };
const lakeGround = { gravel: '#aaa698', earth: '#8d7450', grass: '#6db254', high: '#4d8a4c', patch: '#a2cc62', patchShare: 0.25, plain: '#6a9e5c', shoulder: '#7da655', road: '#63676f', line: '#eceadf' };
const downsGround = { gravel: '#c9bfa2', earth: '#b09468', grass: '#a3ad52', high: '#8f9f4a', patch: '#d2bd6c', patchShare: 0.35, plain: '#a0a758', shoulder: '#b9b886', road: '#706f6d', line: '#f4f1e4' };
const emberGround = { gravel: '#8d8478', earth: '#74553a', grass: '#7d9140', high: '#8a7a3e', patch: '#c9702f', patchShare: 0.3, plain: '#76803f', shoulder: '#8f8148', road: '#575961', line: '#eae2cd' };
const jadeGround = { gravel: '#c4bba4', earth: '#8f7048', grass: '#5fa757', high: '#3d8060', patch: '#a4c65c', patchShare: 0.25, plain: '#5f9c62', shoulder: '#86a65c', road: '#5e6166', line: '#f0e8d6' };

const DAY_EFFECTS: EffectsLook = { exposure: 1, glow: 0.4, shade: 0.7 };
const DUSK_EFFECTS: EffectsLook = { exposure: 1.08, glow: 0.55, shade: 0.75 };

export const LOOK: Record<LandId, Record<SkyTheme, SceneLook>> = {
  valley: {
    day: {
      ...valleyGround,
      skyTop: '#76b1dc', skyMid: '#bfdde8', horizon: '#f6ecd6', fog: '#e6e9dc', fogNear: 60, fogFar: 1700,
      sun: '#ffe3b0', sunI: 2.7, sunAz: 114, sunEl: 28, sunGlow: 0.6,
      hemiSky: '#d3e6f6', hemiGround: '#7a8a58', hemiI: 1.2,
      far: '#6f9f78', cloud: '#fffaf0', cloudShade: '#b9c6cf', cloudCover: 0.43,
      effects: DAY_EFFECTS,
    },
    dusk: {
      ...valleyGround, grass: '#56914b', high: '#3f7347', patch: '#7fa35a', plain: '#4d7050', road: '#53565f',
      skyTop: '#2c3a72', skyMid: '#a4749f', horizon: '#ffcfae', fog: '#d8a9a6', fogNear: 60, fogFar: 1700,
      sun: '#ffb98a', sunI: 2.4, sunAz: 276, sunEl: 18, sunGlow: 1,
      hemiSky: '#b9aeea', hemiGround: '#6d6664', hemiI: 1.45,
      far: '#55668a', cloud: '#ffd9d2', cloudShade: '#8d6a92', cloudCover: 0.43,
      effects: DUSK_EFFECTS,
    },
  },
  rolling: {
    day: {
      ...downsGround,
      skyTop: '#2a86de', skyMid: '#86c1f0', horizon: '#e2eff4', fog: '#dbe7ea', fogNear: 140, fogFar: 3300,
      sun: '#fff0cf', sunI: 3.0, sunAz: 168, sunEl: 29, sunGlow: 0.6,
      hemiSky: '#c6e2ff', hemiGround: '#8c8450', hemiI: 1.12,
      far: '#9aa663', cloud: '#ffffff', cloudShade: '#a9bfd4', cloudCover: 0.43,
      effects: DAY_EFFECTS,
    },
    dusk: {
      ...downsGround, grass: '#8f8a48', high: '#76753f', patch: '#b99a55', plain: '#7a7346', shoulder: '#988f62', road: '#5c5557',
      skyTop: '#27437f', skyMid: '#c98568', horizon: '#ffd98a', fog: '#e8b67c', fogNear: 120, fogFar: 2900,
      sun: '#ffc170', sunI: 2.7, sunAz: 300, sunEl: 18, sunGlow: 1,
      hemiSky: '#a9a2d8', hemiGround: '#6e5a48', hemiI: 1.25,
      far: '#86754f', cloud: '#ffe0b0', cloudShade: '#a5727a', cloudCover: 0.43,
      effects: DUSK_EFFECTS,
    },
  },
  emberwood: {
    day: {
      ...emberGround,
      skyTop: '#3f86c6', skyMid: '#9cc4da', horizon: '#fbdcae', fog: '#b9cadb', fogNear: 110, fogFar: 2600,
      sun: '#ffd9a0', sunI: 3.2, sunAz: 96, sunEl: 29, sunGlow: 0.6,
      hemiSky: '#c6dbf6', hemiGround: '#8a7560', hemiI: 1.35,
      far: '#66738e', cloud: '#fff6ea', cloudShade: '#a3acc0', cloudCover: 0.43,
      effects: DAY_EFFECTS,
    },
    dusk: {
      ...emberGround, grass: '#6f7a3a', high: '#735f38', patch: '#b05f2c', plain: '#58523a', road: '#46434e',
      skyTop: '#1b1540', skyMid: '#8a3a5c', horizon: '#ff9a52', fog: '#c9785a', fogNear: 90, fogFar: 2100,
      sun: '#ffa566', sunI: 3.0, sunAz: 300, sunEl: 23, sunGlow: 1,
      hemiSky: '#a591e0', hemiGround: '#6e5048', hemiI: 1.45,
      far: '#5a4c74', cloud: '#ffab84', cloudShade: '#7a3f68', cloudCover: 0.43,
      effects: DUSK_EFFECTS,
    },
  },
  lake: {
    day: {
      ...lakeGround,
      skyTop: '#3f93d8', skyMid: '#a3d3f0', horizon: '#eef5f6', fog: '#cfe2ec', fogNear: 200, fogFar: 4600,
      sun: '#ffebc0', sunI: 2.95, sunAz: 114, sunEl: 29, sunGlow: 0.6,
      hemiSky: '#cde6fb', hemiGround: '#7c8a5a', hemiI: 1.2,
      far: '#7f94ad', cloud: '#ffffff', cloudShade: '#a9bdd2', cloudCover: 0.43,
      effects: DAY_EFFECTS,
    },
    dusk: {
      ...lakeGround, grass: '#56904f', high: '#3c6a4c', patch: '#7fa35a', plain: '#4d7050', road: '#53565f',
      skyTop: '#22356f', skyMid: '#b0709a', horizon: '#ffc79a', fog: '#c99aa6', fogNear: 160, fogFar: 4200,
      sun: '#ffb37c', sunI: 2.6, sunAz: 258, sunEl: 20, sunGlow: 1,
      hemiSky: '#b0abea', hemiGround: '#6d6664', hemiI: 1.45,
      far: '#4f5c88', cloud: '#ffd2c4', cloudShade: '#87608f', cloudCover: 0.43,
      effects: DUSK_EFFECTS,
    },
  },  // soft mist over green hills, and a peach-colored evening
  jade: {
    day: {
      ...jadeGround,
      skyTop: '#4f9fc6', skyMid: '#b5dcdc', horizon: '#fbead0', fog: '#dbe6da', fogNear: 110, fogFar: 3000,
      sun: '#ffe5b4', sunI: 2.9, sunAz: 114, sunEl: 29, sunGlow: 0.6,
      hemiSky: '#cfe8ea', hemiGround: '#788656', hemiI: 1.2,
      far: '#6d978c', cloud: '#fff8ee', cloudShade: '#b0c0c6', cloudCover: 0.43,
      effects: DAY_EFFECTS,
    },
    dusk: {
      ...jadeGround, grass: '#528b4d', high: '#356a53', patch: '#86a355', plain: '#4a7054', road: '#4b4d54',
      skyTop: '#2a2a63', skyMid: '#bb6485', horizon: '#ffbe86', fog: '#d69a96', fogNear: 90, fogFar: 2900,
      sun: '#ffb176', sunI: 2.6, sunAz: 258, sunEl: 20, sunGlow: 1,
      hemiSky: '#b4a8e6', hemiGround: '#6a6258', hemiI: 1.4,
      far: '#5a5f86', cloud: '#ffd0bd', cloudShade: '#8d5f88', cloudCover: 0.43,
      effects: DUSK_EFFECTS,
    },
  },
};
