const Snoowrap = require('snoowrap');

// Detect if we should use Mock Mode due to missing/placeholder credentials
const isPlaceholder = (val) => !val || val.startsWith('your_') || val.trim() === '';
const useMockMode =
  isPlaceholder(process.env.REDDIT_CLIENT_ID) ||
  isPlaceholder(process.env.REDDIT_CLIENT_SECRET) ||
  isPlaceholder(process.env.REDDIT_USERNAME) ||
  isPlaceholder(process.env.REDDIT_PASSWORD);

let redditClient = null;

function getRedditClient() {
  if (useMockMode) {
    return null;
  }
  if (!redditClient) {
    try {
      redditClient = new Snoowrap({
        userAgent: process.env.REDDIT_USER_AGENT || 'node:echopips-assistant:v1.0.0',
        clientId: process.env.REDDIT_CLIENT_ID,
        clientSecret: process.env.REDDIT_CLIENT_SECRET,
        username: process.env.REDDIT_USERNAME,
        password: process.env.REDDIT_PASSWORD
      });
    } catch (error) {
      console.warn(`Failed to initialize Snoowrap: ${error.message}. Defaulting to Mock Mode.`);
      redditClient = null;
    }
  }
  return redditClient;
}

/**
 * Fetch new posts from target subreddits.
 * Supports Mock Mode fallback.
 * @param {string[]} subreddits
 * @param {number} limit
 * @returns {Promise<Array<Object>>}
 */
async function fetchNewPosts(subreddits, limit = 25) {
  if (useMockMode || !getRedditClient()) {
    console.log('--- Running Reddit Client in Mock Mode ---');
    return [
      {
        id: 'mock_post_1',
        subreddit: 'forex',
        title: 'Struggling with the discipline gap and emotional overtrading',
        selftext: 'Hey guys, I have been trading forex for about 6 months now. I backtested a strategy that works, but in live trading I struggle to follow my plan. Whenever I hit a loss limit I start revenge trading and overtrading because of emotional discipline gaps. Any tips on how to stick to my plan and trade with more structure?',
        author: 'pip_master_99',
        url: 'https://www.reddit.com/r/forex/comments/mock_post_1',
        created_utc: Date.now() / 1000
      },
      {
        id: 'mock_post_2',
        subreddit: 'futuresTrading',
        title: 'Too much time spent on market research - any tools?',
        selftext: 'I trade futures part-time after work. I spend 4 hours every night doing market research, but by the time the market opens, I am exhausted and make emotional decisions. I really want to reduce research burden and find a credible way to automate my research prep. What do you guys use?',
        author: 'chartist_guy',
        url: 'https://www.reddit.com/r/futuresTrading/comments/mock_post_2',
        created_utc: Date.now() / 1000 - 300
      },
      {
        id: 'mock_post_3',
        subreddit: 'Daytrading',
        title: 'Check out my cool setup!',
        selftext: 'Just wanted to share my 3 screen setup. Got the charts loaded up, ready for the week. Let me know what you think!',
        author: 'screen_setup_flexer',
        url: 'https://www.reddit.com/r/Daytrading/comments/mock_post_3',
        created_utc: Date.now() / 1000 - 600
      }
    ];
  }

  const client = getRedditClient();
  const allPosts = [];

  for (const sub of subreddits) {
    try {
      console.log(`Fetching new posts from r/${sub}...`);
      const posts = await client.getSubreddit(sub).getNew({ limit });
      for (const post of posts) {
        allPosts.push({
          id: post.id,
          subreddit: post.subreddit.display_name,
          title: post.title,
          selftext: post.selftext,
          author: post.author.name,
          url: `https://www.reddit.com${post.permalink}`,
          created_utc: post.created_utc
        });
      }
    } catch (error) {
      console.error(`Error fetching from r/${sub}:`, error.message);
    }
  }

  // Sort newest first
  return allPosts.sort((a, b) => b.created_utc - a.created_utc);
}

/**
 * Fetch subreddit rules text.
 * Supports Mock Mode fallback.
 * @param {string} subredditName
 * @returns {Promise<string>}
 */
async function fetchSubredditRulesText(subredditName) {
  if (useMockMode || !getRedditClient()) {
    if (subredditName.toLowerCase() === 'forex') {
      return `Rule 1: Keep posts relevant to Forex.
Rule 2: No commercial advertising. Self-promotion is strictly prohibited. You cannot link to your own products or services.
Rule 3: Keep it civil.`;
    }
    return `Rule 1: Content must relate to trading.
Rule 2: Helpful links allowed in context. Self-promotion must be declared. No spamming.
Rule 3: No abuse.`;
  }

  const client = getRedditClient();
  try {
    const rulesData = await client.getSubreddit(subredditName).getRules();
    if (rulesData && Array.isArray(rulesData.rules)) {
      return rulesData.rules
        .map((rule, idx) => `Rule ${idx + 1}: ${rule.short_name}\nDescription: ${rule.description || 'No description'}`)
        .join('\n\n');
    }
    return 'No rules found for this subreddit.';
  } catch (error) {
    console.error(`Error fetching rules for r/${subredditName}:`, error.message);
    return 'Could not retrieve subreddit rules.';
  }
}

/**
 * Fetch last 100 comments submitted by the user.
 * Supports Mock Mode fallback.
 * @param {string} username
 * @returns {Promise<string[]>}
 */
async function fetchUserComments(username) {
  if (useMockMode || !getRedditClient()) {
    return [
      'Struggling with discipline is common. Have you tried automating your plans?',
      'Consistent market research is key. I spent a long time automating my analysis.',
      'I found that keeping a structured journal helped me eliminate the discipline gap.'
    ];
  }

  const client = getRedditClient();
  try {
    const targetUser = username || process.env.REDDIT_USERNAME;
    console.log(`Fetching last 100 comments for /u/${targetUser}...`);
    const comments = await client.getUser(targetUser).getComments({ limit: 100 });
    return comments.map(comment => comment.body);
  } catch (error) {
    console.error(`Error fetching comments for user ${username}:`, error.message);
    return [];
  }
}

module.exports = {
  useMockMode,
  fetchNewPosts,
  fetchSubredditRulesText,
  fetchUserComments
};
