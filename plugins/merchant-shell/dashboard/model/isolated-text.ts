const FIRST_STRONG_ISOLATE = '⁨';
const POP_DIRECTIONAL_ISOLATE = '⁩';

/**
 * Merchant text set apart from the translated sentence around it, so a Latin title keeps its order inside an Arabic
 * sentence. Titles never hold isolate controls themselves (D2144).
 */
export const isolatedText = (text: string): string => `${FIRST_STRONG_ISOLATE}${text}${POP_DIRECTIONAL_ISOLATE}`;
