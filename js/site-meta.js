export const SITE_VERSION = "v2.02.1";

export const SUBMISSION_RULES = Object.freeze({
    fpsLimit: 720,
    legacyGraceHours: 72,
});

export const ENJOYMENT_RULES = Object.freeze({
    defaultScore: 50,
    minScore: 0,
    maxScore: 100,
    maxDecimals: 1,
    verifierWeight: 0.5,
    completionistsWeight: 0.5,
    maxPointModifier: 0.25,
    dmGraceWindow: "2-3 hours",
});
