const KJ_PER_KCAL = 4.184;
const GROSS_EFFICIENCY = 0.24;

export const KCAL_PER_KJ = 1 / (KJ_PER_KCAL * GROSS_EFFICIENCY);

export const kcalFromKj = (kilojoules: number): number => kilojoules * KCAL_PER_KJ;
