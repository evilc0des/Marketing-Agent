const { OpenAI } = require('openai');

/**
 * Helper to extract and parse JSON from LLM response (handling markdown code blocks).
 * @param {string} text
 * @returns {any}
 */
function cleanAndParseJSON(text) {
  let cleanText = text.trim();
  // Remove markdown code blocks if present
  if (cleanText.startsWith('```')) {
    cleanText = cleanText.replace(/^```(?:json)?\s*/i, '');
    cleanText = cleanText.replace(/\s*```$/i, '');
  }
  return JSON.parse(cleanText.trim());
}

// Detect if we should use Mock Mode due to missing/placeholder DO API Key
const useMockLLM = !process.env.DO_API_KEY || process.env.DO_API_KEY.startsWith('your_') || process.env.DO_API_KEY.trim() === '';

/**
 * Gets configured OpenAI client for DigitalOcean inference
 * @returns {OpenAI}
 */
function getClient() {
  const apiKey = process.env.DO_API_KEY;
  const baseURL = process.env.DO_BASE_URL || 'https://inference.do-ai.run/v1';

  if (!apiKey || apiKey.startsWith('your_')) {
    throw new Error('DO_API_KEY is not defined in the environment variables.');
  }

  return new OpenAI({
    apiKey,
    baseURL
  });
}

/**
 * Dynamically evaluates subreddit rules to see if self-promotion is blocked.
 * @param {string} subredditName
 * @param {string} rulesText
 * @returns {Promise<{selfPromoAllowed: string, reason: string}>}
 */
async function evaluateSubredditRules(subredditName, rulesText) {
  if (useMockLLM) {
    console.log(`[LLM Mock] Evaluating rules for r/${subredditName}...`);
    // Forex blocks promo in mock rules; futuresTrading allows it
    if (subredditName.toLowerCase() === 'forex') {
      return {
        selfPromoAllowed: 'NO',
        reason: 'Rule 2 explicitly blocks commercial advertising and self-promotion.'
      };
    }
    return {
      selfPromoAllowed: 'YES',
      reason: 'Self-promotion is allowed under Rule 2 if helpful context is provided.'
    };
  }

  const openai = getClient();
  const model = process.env.DO_MODEL_NAME || 'deepseek-4-flash';

  const systemPrompt = `You are a Reddit compliance officer. Your task is to evaluate the provided subreddit rules and determine if self-promotion, self-marketing, advertising, or sharing links to one's own product/service is explicitly blocked.
Your response MUST be a JSON object with exactly two keys:
1. "selfPromoAllowed": String, either "YES" or "NO"
2. "reason": String, a one-sentence summary explaining why, referencing the specific rule name or number if applicable.

Example output:
{
  "selfPromoAllowed": "NO",
  "reason": "Rule 4 explicitly states 'No self-promotion or blog spam is permitted'."
}`;

  const userPrompt = `Subreddit: r/${subredditName}
Rules text:
${rulesText}

Please evaluate if self-promotion is allowed.`;

  try {
    const response = await openai.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.1,
      response_format: { type: 'json_object' }
    });

    const content = response.choices[0].message.content;
    return cleanAndParseJSON(content);
  } catch (error) {
    console.error(`Error in evaluateSubredditRules for r/${subredditName}:`, error.message);
    // Safe default to YES if we can't parse or call LLM, or NO to be conservative. Let's return NO to be safe.
    return {
      selfPromoAllowed: 'NO',
      reason: `Failed to evaluate rules due to API error: ${error.message}`
    };
  }
}

/**
 * Generates 3 reply variants for a specific matched Reddit post.
 * @param {string} postTitle
 * @param {string} postBody
 * @param {string} matchedPhrase
 * @param {Object} config
 * @returns {Promise<string[]>} Array of 3 reply strings
 */
async function generateReplyVariants(postTitle, postBody, matchedPhrase, config) {
  if (useMockLLM) {
    console.log(`[LLM Mock] Generating 3 reply variants for matched phrase "${matchedPhrase}"...`);
    return [
      `Hi, I completely relate to that "${matchedPhrase}" challenge. In trading, emotional gaps usually occur when we have too much research overhead or lack a structured plan. A platform like EchoPips can help you automate your market prep and research, allowing you to execute with a disciplined, repeatable process rather than reacting emotionally.`,
      `Overtrading and struggling to follow a plan are classic symptoms of fatigue and emotional bias. One effective way to combat the "${matchedPhrase}" issue is to limit your manual analysis time. By automating your forex/futures research via a structured platform like EchoPips, you reduce the decision-making fatigue and can stick to your loss limits more consistently.`,
      `Struggling with "${matchedPhrase}" is something almost every retail trader goes through. EchoPips was designed specifically to bridge this gap by automating consistent market research and providing a clear, structural roadmap. This removes the emotional weight of ad-hoc decisions so you can trade with structure and feel more in control.`
    ];
  }

  const openai = getClient();
  const model = process.env.DO_MODEL_NAME || 'deepseek-4-flash';

  const systemPrompt = `You are a helpful, empathetic, and professional forex and futures trading coach representing EchoPips.
EchoPips Platform Information:
- Product Purpose: ${config.productPurpose}
- Target Audience & Value: ${config.productDescription}

Your objective is to generate 3 distinct reply variants to a Reddit user's post. Each variant must adhere to these guidelines:
${config.replyGuidelines.map(g => `- ${g}`).join('\n')}

Format your reply STRICTLY as a JSON object with a single "replies" key containing an array of exactly 3 strings (each representing a markdown-formatted response).

Example format:
{
  "replies": [
    "First reply text...",
    "Second reply text...",
    "Third reply text..."
  ]
}`;

  const userPrompt = `Matched keyword/phrase: "${matchedPhrase}"
Reddit Post Title: "${postTitle}"
Reddit Post Body:
"${postBody}"

Generate the 3 reply variants.`;

  try {
    const response = await openai.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.7,
      response_format: { type: 'json_object' }
    });

    const content = response.choices[0].message.content;
    const parsed = cleanAndParseJSON(content);

    if (parsed && Array.isArray(parsed.replies)) {
      return parsed.replies;
    }
    throw new Error('LLM did not return a valid array of replies.');
  } catch (error) {
    console.error(`Error in generateReplyVariants:`, error.message);
    return [
      `Hi, I noticed you mentioned struggling with "${matchedPhrase}". In trading, structure is everything... [Fallback Reply Variant 1]`,
      `Managing emotions is tough. Creating a disciplined plan helps solve the "${matchedPhrase}" challenge... [Fallback Reply Variant 2]`,
      `Consistent market research takes time. Automation can help reduce that burden... [Fallback Reply Variant 3]`
    ];
  }
}

module.exports = {
  evaluateSubredditRules,
  generateReplyVariants
};
