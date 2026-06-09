/**
 * Computes character bigrams for a given string.
 * @param {string} str
 * @returns {Set<string>}
 */
function getBigrams(str) {
  const bigrams = new Set();
  const clean = str.toLowerCase().replace(/\s+/g, ' ');
  for (let i = 0; i < clean.length - 1; i++) {
    bigrams.add(clean.substring(i, i + 2));
  }
  return bigrams;
}

/**
 * Calculates string similarity using Dice's Coefficient (value between 0.0 and 1.0).
 * @param {string} str1
 * @param {string} str2
 * @returns {number} Similarity score
 */
function compareTwoStrings(str1, str2) {
  const s1 = (str1 || '').trim();
  const s2 = (str2 || '').trim();

  if (s1 === s2) return 1.0;
  if (s1.length < 2 || s2.length < 2) return 0.0;

  const pairs1 = getBigrams(s1);
  const pairs2 = getBigrams(s2);

  let intersection = 0;
  for (const pair of pairs1) {
    if (pairs2.has(pair)) {
      intersection++;
    }
  }

  return (2.0 * intersection) / (pairs1.size + pairs2.size);
}

/**
 * Compares a candidate text against an array of existing comments.
 * Returns the highest similarity score found.
 * @param {string} candidate
 * @param {string[]} existingComments
 * @returns {{ score: number, mostSimilar: string|null }}
 */
function checkAgainstHistory(candidate, existingComments) {
  let maxScore = 0.0;
  let mostSimilar = null;

  for (const comment of existingComments) {
    const score = compareTwoStrings(candidate, comment);
    if (score > maxScore) {
      maxScore = score;
      mostSimilar = comment;
    }
  }

  return {
    score: maxScore,
    mostSimilar
  };
}

module.exports = {
  compareTwoStrings,
  checkAgainstHistory
};
