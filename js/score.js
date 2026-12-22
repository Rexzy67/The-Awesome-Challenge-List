import { ENJOYMENT_RULES } from './site-meta.js';

/**
 * Numbers of decimal digits to round to
 */
const scale = 3;

export const DEFAULT_ENJOYMENT = ENJOYMENT_RULES.defaultScore;

const enjoymentPattern = /^\d{1,3}([.,]\d)?$/;

function roundToOneDecimal(num) {
    return Math.round((num + Number.EPSILON) * 10) / 10;
}

/**
 * Parse an enjoyment rating from 0 to 100 with up to 1 decimal place.
 * Accepts both '.' and ',' as decimal separators. Returns null if empty or invalid.
 * @param {Number|String|null|undefined} value
 * @returns {Number|null}
 */
export function parseEnjoyment(value) {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    if (typeof value === 'boolean') {
        return null;
    }

    const raw = typeof value === 'number'
        ? (Number.isFinite(value) ? String(value) : '')
        : String(value).trim();

    if (!enjoymentPattern.test(raw)) {
        return null;
    }

    const parsed = Number(raw.replace(',', '.'));
    if (
        !Number.isFinite(parsed)
        || parsed < ENJOYMENT_RULES.minScore
        || parsed > ENJOYMENT_RULES.maxScore
    ) {
        return null;
    }

    return roundToOneDecimal(parsed);
}

/**
 * Format an enjoyment score with 1 decimal place.
 * @param {Number|String|null|undefined} value
 * @returns {String}
 */
export function formatEnjoyment(value) {
    const parsed = parseEnjoyment(value);
    return (parsed ?? DEFAULT_ENJOYMENT).toFixed(1);
}

/**
 * Compute a level's weighted enjoyment rating:
 * 50% verifier score + 50% average of completionists' (100%) scores.
 * Missing scores default to 50.0. If there are no completions yet, uses verifier score.
 * @param {Object} level
 * @returns {{
 *   rating: Number,
 *   verifierScore: Number,
 *   verifierDefaulted: Boolean,
 *   completionistAverage: Number|null,
 *   completionistCount: Number,
 *   defaultedRecordCount: Number,
 * }}
 */
export function calculateEnjoyment(level) {
    const verifierParsed = parseEnjoyment(level?.verifierEnjoyment);
    const verifierScore = verifierParsed ?? DEFAULT_ENJOYMENT;
    const records = Array.isArray(level?.records) ? level.records : [];
    const completions = records.filter((record) => Number(record.percent) === 100);

    if (completions.length === 0) {
        return {
            rating: roundToOneDecimal(verifierScore),
            verifierScore,
            verifierDefaulted: verifierParsed === null,
            completionistAverage: null,
            completionistCount: 0,
            defaultedRecordCount: 0,
        };
    }

    let sum = 0;
    let defaultedRecordCount = 0;
    completions.forEach((record) => {
        const parsed = parseEnjoyment(record.enjoyment);
        if (parsed === null) {
            defaultedRecordCount += 1;
            sum += DEFAULT_ENJOYMENT;
        } else {
            sum += parsed;
        }
    });

    const completionistAverage = roundToOneDecimal(sum / completions.length);
    const rating = roundToOneDecimal(
        verifierScore * ENJOYMENT_RULES.verifierWeight
        + (sum / completions.length) * ENJOYMENT_RULES.completionistsWeight,
    );

    return {
        rating,
        verifierScore,
        verifierDefaulted: verifierParsed === null,
        completionistAverage,
        completionistCount: completions.length,
        defaultedRecordCount,
    };
}

/**
 * Compute the list points multiplier for an enjoyment rating.
 * Neutral (1.0x) at 50.0, linear scaling by +/- maxPointModifier across 0..100.
 * @param {Number|String|null|undefined} enjoyment
 * @returns {Number}
 */
export function enjoymentMultiplier(enjoyment = DEFAULT_ENJOYMENT) {
    const parsed = parseEnjoyment(enjoyment) ?? DEFAULT_ENJOYMENT;
    return 1 + ((parsed - DEFAULT_ENJOYMENT) / DEFAULT_ENJOYMENT) * ENJOYMENT_RULES.maxPointModifier;
}

/**
 * Calculate the score awarded when having a certain percentage on a list level
 * @param {Number} rank Position on the list
 * @param {Number} percent Percentage of completion
 * @param {Number} minPercent Minimum percentage required
 * @param {Number} [enjoyment=50] Weighted enjoyment rating (0-100)
 * @returns {Number}
 */
export function score(rank, percent, minPercent, enjoyment = DEFAULT_ENJOYMENT) {
    if (rank > 150) {
        return 0;
    }
    if (rank > 75 && percent < 100) {
        return 0;
    }

    // Old formula
    /*
    let score = (100 / Math.sqrt((rank - 1) / 50 + 0.444444) - 50) *
        ((percent - (minPercent - 1)) / (100 - (minPercent - 1)));
    */
    // New formula
    let score = (-24.9975 * Math.pow(rank - 1, 0.4) + 200) *
        ((percent - (minPercent - 1)) / (100 - (minPercent - 1)));

    score = Math.max(0, score) * enjoymentMultiplier(enjoyment);

    if (percent != 100) {
        return round(score - score / 3);
    }

    return Math.max(round(score), 0);
}

export function round(num) {
    if (!('' + num).includes('e')) {
        return +(Math.round(num + 'e+' + scale) + 'e-' + scale);
    } else {
        var arr = ('' + num).split('e');
        var sig = '';
        if (+arr[1] + scale > 0) {
            sig = '+';
        }
        return +(
            Math.round(+arr[0] + 'e' + sig + (+arr[1] + scale)) +
            'e-' +
            scale
        );
    }
}
