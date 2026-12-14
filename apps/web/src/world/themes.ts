export interface Theme {
  ground: number[];
  rock: number;
  walls: number[];
  roofs: number[];
  gabled: boolean;
  window: { width: number; height: number; gap: number; colour: number };
  balcony: number | null;
  stone: number;
  verge: number;
  tufts: number;
  flowers: number | null;
  shutter: number | null;
  trees: { forest: [TreeKind, number][]; single: TreeKind; treeScale: number };
  peaks: { height: number; snow: number; rock: number } | null;
  treeline: number | null;
  gardens: number;
  avenue: number | null;
  roadside: Roadside;
  style: "plain" | "chalet" | "timbered" | "panels";
}

export interface Roadside {
  posts: boolean;
  barrier: "rail" | "parapet";
  lamps: boolean;
}

export type TreeKind = "pine" | "spruce" | "leafy" | "olive" | "scots" | "cypress";

export const THEMES: Record<string, Theme> = {
  mallorca: {
    ground: [0x9aa35a, 0x4f6639, 0xc2a566, 0x9ea078, 0xa8a399, 0xe3cf98, 0x1f86a8, 0x93905a],
    rock: 0xc3b8a4,
    walls: [0xd9b27c, 0xe3c08a, 0xcfa271, 0xe8d2a8],
    roofs: [0xb8663f, 0xc2774a, 0xa95a38],
    gabled: true,
    window: { width: 0.8, height: 1.25, gap: 3, colour: 0x2b3640 },
    balcony: null,
    stone: 0xc0b095,
    verge: 0xc8b48c,
    tufts: 1,
    flowers: 0xc8402f,
    shutter: 0x2f5a46,
    trees: { forest: [["pine", 0.65], ["olive", 0.35]], single: "olive", treeScale: 0.85 },
    peaks: null,
    treeline: null,
    gardens: 1.6,
    avenue: null,
    roadside: { posts: false, barrier: "parapet", lamps: false },
    style: "plain",
  },
  berlin: {
    ground: [0x74935a, 0x45663f, 0xa9a468, 0xa3a3a0, 0x9b9a96, 0xcdbd93, 0x4a6f86, 0x7f8a5c],
    rock: 0x9b9a96,
    walls: [0xd6cbb6, 0xcdb891, 0xc2a798, 0xdad3c8, 0xa9b0b2, 0xb9a48c],
    roofs: [0x45474d, 0x55585e, 0x6e4a40],
    gabled: false,
    window: { width: 1, height: 1.8, gap: 2.4, colour: 0x39424f },
    balcony: 0x6b6e73,
    stone: 0x8d8a86,
    verge: 0xb4b2ad,
    tufts: 0.35,
    flowers: null,
    shutter: null,
    trees: { forest: [["leafy", 0.9], ["scots", 0.1]], single: "leafy", treeScale: 1 },
    peaks: null,
    treeline: 0x5d7a68,
    gardens: 1,
    avenue: 13,
    roadside: { posts: false, barrier: "rail", lamps: true },
    style: "panels",
  },
  brandenburg: {
    ground: [0x86985a, 0x4a6040, 0xc9b66a, 0x8f9a66, 0xa89c86, 0xd8c690, 0x3f647c, 0x9a9660],
    rock: 0xa89c86,
    walls: [0xa5533d, 0xb5664a, 0xe9e0cb, 0xd8c9a8],
    roofs: [0x9c4231, 0x8a3b2e, 0x55585e],
    gabled: true,
    window: { width: 0.9, height: 1.2, gap: 2.8, colour: 0x3a4552 },
    balcony: null,
    stone: 0x9d7a66,
    verge: 0xc9b98e,
    tufts: 1,
    flowers: 0xf2d64b,
    shutter: null,
    trees: { forest: [["scots", 0.85], ["leafy", 0.15]], single: "leafy", treeScale: 1.1 },
    peaks: null,
    treeline: 0x4e6b57,
    gardens: 1.6,
    avenue: null,
    roadside: { posts: true, barrier: "rail", lamps: false },
    style: "plain",
  },
  bavaria: {
    ground: [0x6e9c4a, 0x34583a, 0xaeb35e, 0x87a860, 0x9d968a, 0xcfc29a, 0x2f7f9e, 0x6f9a45],
    rock: 0x9d968a,
    walls: [0xfbf8ef, 0xf6efdc, 0xfdfdfa, 0xf1dfa8],
    roofs: [0x8e3f2c, 0x6f3a2a, 0xa34b32],
    gabled: true,
    window: { width: 0.85, height: 1.1, gap: 2.6, colour: 0x4a3526 },
    balcony: 0x6b4426,
    stone: 0xa8a498,
    verge: 0xb9ad92,
    tufts: 1.4,
    flowers: 0xfafaf2,
    shutter: 0x2f5a3a,
    trees: { forest: [["spruce", 0.75], ["leafy", 0.25]], single: "leafy", treeScale: 1.15 },
    peaks: { height: 1, snow: 0xe3ebf3, rock: 0x7d99b8 },
    treeline: null,
    gardens: 1.4,
    avenue: null,
    roadside: { posts: true, barrier: "rail", lamps: false },
    style: "chalet",
  },
  hamburg: {
    ground: [0x6f9150, 0x3f6440, 0xa9a868, 0x9a9b96, 0x9b968d, 0xd2c29a, 0x45708a, 0x7d8a5c],
    rock: 0x9b968d,
    walls: [0x9c4a36, 0xa8573f, 0x8a4433, 0xf1eee6, 0xe9e4d8, 0xb35f45],
    roofs: [0x4a4d53, 0x8e3f2f, 0x5b5e63],
    gabled: true,
    window: { width: 0.95, height: 1.5, gap: 2.6, colour: 0x2f3a46 },
    balcony: null,
    stone: 0x8d7a6c,
    verge: 0xb6b2a8,
    tufts: 0.8,
    flowers: 0xf4e04d,
    shutter: null,
    trees: { forest: [["leafy", 0.75], ["scots", 0.25]], single: "leafy", treeScale: 1.1 },
    peaks: null,
    treeline: 0x587463,
    gardens: 1.4,
    avenue: 16,
    roadside: { posts: true, barrier: "rail", lamps: false },
    style: "plain",
  },
  tyrol: {
    ground: [0x6c9a48, 0x2c4f33, 0xa9ae5e, 0x8fa060, 0x9a958d, 0xcbbf98, 0x3d8aa6, 0x6f9445],
    rock: 0x9a958d,
    walls: [0xf5efe2, 0xefe6d0, 0xfaf7ef, 0x8a5a3a],
    roofs: [0x5c4a3f, 0x6e3a2c, 0x4f5258],
    gabled: true,
    window: { width: 0.8, height: 1.05, gap: 2.4, colour: 0x3c2c20 },
    balcony: 0x6a4325,
    stone: 0x9a958d,
    verge: 0xb4aa92,
    tufts: 1.3,
    flowers: 0xd8443a,
    shutter: 0x6a4325,
    trees: { forest: [["spruce", 0.85], ["leafy", 0.15]], single: "spruce", treeScale: 1.2 },
    peaks: { height: 1.7, snow: 0xeef3f8, rock: 0x6f86a3 },
    treeline: null,
    gardens: 1.2,
    avenue: null,
    roadside: { posts: true, barrier: "rail", lamps: false },
    style: "chalet",
  },
  garda: {
    ground: [0x8d9a55, 0x48633a, 0xb8a868, 0x9c9a74, 0xb9b1a2, 0xe0cfa0, 0x2c86a0, 0x8a8c56],
    rock: 0xc9c0b0,
    walls: [0xe2b878, 0xd9a066, 0xedd3a4, 0xc98a5c, 0xf0e2c4],
    roofs: [0xb4603c, 0xa8553a, 0xc2714a],
    gabled: true,
    window: { width: 0.75, height: 1.3, gap: 2.8, colour: 0x2b3640 },
    balcony: null,
    stone: 0xc2b39a,
    verge: 0xc8b88e,
    tufts: 0.9,
    flowers: 0xe8b23a,
    shutter: 0x3f6a48,
    trees: { forest: [["cypress", 0.35], ["olive", 0.4], ["leafy", 0.25]], single: "cypress", treeScale: 1 },
    peaks: { height: 1.4, snow: 0xd9d4cc, rock: 0x8a8f9a },
    treeline: null,
    gardens: 1.6,
    avenue: null,
    roadside: { posts: true, barrier: "rail", lamps: false },
    style: "plain",
  },
  franconia: {
    ground: [0x7c9a4c, 0x3f5e3a, 0xcdb768, 0x93a062, 0xb0a38c, 0xd9c89a, 0x3f6f86, 0x8f9a58],
    rock: 0xb39a7c,
    walls: [0xd9b88f, 0xc9a57a, 0xf0e6d2, 0xe4d1ae, 0xb88b62],
    roofs: [0xa8432f, 0xb44e36, 0x96392a],
    gabled: true,
    window: { width: 0.85, height: 1.15, gap: 2.6, colour: 0x3a3a3a },
    balcony: null,
    stone: 0xb79d7a,
    verge: 0xc2b48e,
    tufts: 1.1,
    flowers: 0xf0e04a,
    shutter: 0x5a6f4a,
    trees: { forest: [["scots", 0.6], ["leafy", 0.4]], single: "leafy", treeScale: 1.05 },
    peaks: null,
    treeline: 0x546e55,
    gardens: 1.5,
    avenue: null,
    roadside: { posts: true, barrier: "rail", lamps: false },
    style: "timbered",
  },
};

export const themeFor = (name: string): Theme => THEMES[name] ?? THEMES.brandenburg;
