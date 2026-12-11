export const demo = import.meta.env.MODE === "demo";

export const base: string = import.meta.env.BASE_URL;

export const asset = (path: string): string => `${base}${path}`;
