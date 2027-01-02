// Ported from Quotes.kt: 121 quotes from across history, plus David Allen.
// Each QuoteCard spot gets its own shuffled deck for this session, with Back and Next.

export const QUOTES = [
  ["The journey of a thousand miles begins with a single step.", "Lao Tzu, Tao Te Ching"],
  ["Do the difficult things while they are easy and do the great things while they are small.", "Lao Tzu, Tao Te Ching"],
  ["If you seek tranquility, do less. Or more accurately, do what's essential.", "Marcus Aurelius, Meditations"],
  ["Waste no more time arguing what a good man should be. Be one.", "Marcus Aurelius, Meditations"],
  ["Hold every hour in your grasp. Lay hold of today's task, and you will not need to depend so much upon tomorrow's.", "Seneca, Letters to Lucilius"],
  ["It is not that we have a short time to live, but that we waste a lot of it.", "Seneca, On the Shortness of Life"],
  ["Drop by drop is the water pot filled.", "The Buddha, Dhammapada"],
  ["To know what you know and to know what you do not know, that is true knowledge.", "Confucius, Analects"],
  ["To make a mistake and not correct it: this is a real mistake.", "Confucius, Analects"],
  ["First say to yourself what you would be; and then do what you have to do.", "Epictetus, Discourses"],
  ["He who has begun is half done. Dare to be wise; begin!", "Horace, Epistles"],
  ["To every thing there is a season, and a time to every purpose under the heaven.", "Ecclesiastes 3:1"],
  ["Whatsoever thy hand findeth to do, do it with thy might.", "Ecclesiastes 9:10"],
  ["Lost time is never found again.", "Benjamin Franklin, Poor Richard's Almanack"],
  ["Well done is better than well said.", "Benjamin Franklin, Poor Richard's Almanack"],
  ["Nothing will ever be attempted, if all possible objections must be first overcome.", "Samuel Johnson, Rasselas"],
  ["Our life is frittered away by detail. Simplify, simplify.", "Henry David Thoreau, Walden"],
  ["Do what you can, with what you have, where you are.", "Theodore Roosevelt, quoting Bill Widener"],
  ["What is important is seldom urgent and what is urgent is seldom important.", "Dwight D. Eisenhower, 1954"],
  ["Plans are worthless, but planning is everything.", "Dwight D. Eisenhower, 1957"],
  ["Your mind is for having ideas, not holding them.", "David Allen"],
  ["You can do anything, but not everything.", "David Allen"],

  // Ancient and classical
  ["Take as much care at the end as at the beginning, and there will be no failure.", "Lao Tzu, Tao Te Ching"],
  ["He who knows others is wise; he who knows himself is enlightened.", "Lao Tzu, Tao Te Ching"],
  ["The impediment to action advances action. What stands in the way becomes the way.", "Marcus Aurelius, Meditations"],
  ["Such as are your habitual thoughts, such also will be the character of your mind; for the soul is dyed by the thoughts.", "Marcus Aurelius, Meditations"],
  ["Do not disturb yourself by thinking of the whole of your life.", "Marcus Aurelius, Meditations"],
  ["Very little indeed is necessary for living a happy life.", "Marcus Aurelius, Meditations"],
  ["Do every act of your life as if it were the last.", "Marcus Aurelius, Meditations"],
  ["Begin at once to live, and count each separate day as a separate life.", "Seneca, Letters to Lucilius"],
  ["While we are postponing, life speeds by.", "Seneca, Letters to Lucilius"],
  ["When a man does not know what harbour he is making for, no wind is the right wind.", "Seneca, Letters to Lucilius"],
  ["Everywhere means nowhere.", "Seneca, Letters to Lucilius"],
  ["Life is long if you know how to use it.", "Seneca, On the Shortness of Life"],
  ["The greatest hindrance to living is expectancy, which depends upon the morrow and wastes today.", "Seneca, On the Shortness of Life"],
  ["No great thing is created suddenly, any more than a bunch of grapes or a fig.", "Epictetus, Discourses"],
  ["It is impossible for a man to learn what he thinks he already knows.", "Epictetus, Discourses"],
  ["If you would be a good reader, read; if a writer, write.", "Epictetus, Discourses"],
  ["Some things are within our power, while others are not.", "Epictetus, Enchiridion"],
  ["The beginning is the most important part of any work.", "Plato, The Republic"],
  ["For the things we have to learn before we can do them, we learn by doing them.", "Aristotle, Nicomachean Ethics"],
  ["One swallow does not make a summer, nor does one day.", "Aristotle, Nicomachean Ethics"],
  ["We are what we repeatedly do. Excellence, then, is not an act but a habit.", "Will Durant, summing up Aristotle in The Story of Philosophy"],
  ["If you add only a little to a little and do this often, soon that little will become great.", "Hesiod, Works and Days"],
  ["Work is no disgrace: it is idleness which is a disgrace.", "Hesiod, Works and Days"],
  ["Seize the day, and put as little trust as you can in tomorrow.", "Horace, Odes"],
  ["Time flies, never to be regained.", "Virgil, Georgics"],
  ["Dripping water hollows out a stone.", "Ovid, Letters from the Black Sea"],
  ["It is a bad plan that admits of no modification.", "Publilius Syrus, Sentences"],
  ["The mechanic, who wishes to do his work well, must first sharpen his tools.", "Confucius, Analects"],
  ["The superior man acts before he speaks, and afterwards speaks according to his actions.", "Confucius, Analects"],
  ["All that we are is the result of what we have thought.", "The Buddha, Dhammapada"],
  ["Go to the ant, thou sluggard; consider her ways, and be wise.", "Proverbs 6:6"],
  ["The thoughts of the diligent tend only to plenteousness.", "Proverbs 21:5"],
  ["He that observeth the wind shall not sow; and he that regardeth the clouds shall not reap.", "Ecclesiastes 11:4"],
  ["Take therefore no thought for the morrow: for the morrow shall take thought for the things of itself.", "Matthew 6:34"],
  ["For which of you, intending to build a tower, sitteth not down first, and counteth the cost?", "Luke 14:28"],
  ["Fall down seven times, stand up eight.", "Japanese proverb"],
  ["Before enlightenment, chop wood, carry water. After enlightenment, chop wood, carry water.", "Zen saying"],

  // 1500s to 1800s
  ["Better three hours too soon than a minute too late.", "William Shakespeare, The Merry Wives of Windsor"],
  ["I wasted time, and now doth time waste me.", "William Shakespeare, Richard II"],
  ["There is a tide in the affairs of men, which, taken at the flood, leads on to fortune.", "William Shakespeare, Julius Caesar"],
  ["I have made this letter longer than usual, only because I have not had the time to make it shorter.", "Blaise Pascal, Provincial Letters"],
  ["All the unhappiness of men arises from one single fact, that they cannot stay quietly in their own chamber.", "Blaise Pascal, Pensées"],
  ["There is time enough for everything in the course of the day, if you do but one thing at once; but there is not time enough in the year, if you will do two things at a time.", "Lord Chesterfield, Letters to His Son"],
  ["Know the true value of time; snatch, seize, and enjoy every moment of it. No idleness, no laziness, no procrastination.", "Lord Chesterfield, Letters to His Son"],
  ["The best is the enemy of the good.", "Voltaire"],
  ["Great works are performed not by strength but by perseverance.", "Samuel Johnson, Rasselas"],
  ["The diminutive chains of habit are seldom heavy enough to be felt, till they are too strong to be broken.", "Samuel Johnson, The Vision of Theodore"],
  ["Order. Let all your things have their places; let each part of your business have its time.", "Benjamin Franklin, Autobiography"],
  ["Resolution. Resolve to perform what you ought; perform without fail what you resolve.", "Benjamin Franklin, Autobiography"],
  ["Industry. Lose no time; be always employed in something useful; cut off all unnecessary actions.", "Benjamin Franklin, Autobiography"],
  ["Dost thou love life? Then do not squander time, for that's the stuff life is made of.", "Benjamin Franklin, Poor Richard's Almanack"],
  ["Little strokes fell great oaks.", "Benjamin Franklin, Poor Richard's Almanack"],
  ["One today is worth two tomorrows.", "Benjamin Franklin, The Way to Wealth"],
  ["Have you somewhat to do tomorrow, do it today.", "Benjamin Franklin, The Way to Wealth"],
  ["Never do tomorrow what you can do today. Procrastination is the thief of time. Collar him!", "Mr. Micawber in Charles Dickens, David Copperfield"],
  ["I never could have done what I have done without the habits of punctuality, order, and diligence, without the determination to concentrate myself on one object at a time.", "Charles Dickens, David Copperfield"],
  ["Begin at the beginning, and go on till you come to the end: then stop.", "The King in Lewis Carroll, Alice's Adventures in Wonderland"],
  ["Our main business is not to see what lies dimly at a distance, but to do what lies clearly at hand.", "Thomas Carlyle, Signs of the Times"],
  ["Blessed is he who has found his work; let him ask no other blessedness.", "Thomas Carlyle, Past and Present"],
  ["If you have built castles in the air, your work need not be lost; that is where they should be. Now put the foundations under them.", "Henry David Thoreau, Walden"],
  ["As if you could kill time without injuring eternity.", "Henry David Thoreau, Walden"],
  ["It is not enough to be industrious; so are the ants. What are you industrious about?", "Henry David Thoreau, letter to H.G.O. Blake, 1857"],
  ["Finish each day and be done with it. You have done what you could. Tomorrow is a new day.", "Ralph Waldo Emerson, letter to his daughter"],
  ["Write it on your heart that every day is the best day in the year.", "Ralph Waldo Emerson, Works and Days"],
  ["Let us, then, be up and doing, with a heart for any fate; still achieving, still pursuing, learn to labor and to wait.", "Henry Wadsworth Longfellow, A Psalm of Life"],
  ["Always bear in mind that your own resolution to succeed is more important than any other one thing.", "Abraham Lincoln, letter to Isham Reavis, 1855"],
  ["A man who dares to waste one hour of time has not discovered the value of life.", "Charles Darwin, letter to his sister Susan, 1836"],
  ["Procrastination is the thief of time.", "Edward Young, Night-Thoughts"],
  ["Seize the very first possible opportunity to act on every resolution you make.", "William James, The Principles of Psychology"],
  ["Never suffer an exception to occur till the new habit is securely rooted in your life.", "William James, The Principles of Psychology"],

  // 1900s to today
  ["Far better is it to dare mighty things, to win glorious triumphs, even though checkered by failure, than to take rank with those poor spirits who neither enjoy much nor suffer much.", "Theodore Roosevelt, The Strenuous Life, 1899"],
  ["Nothing in the world is worth having or worth doing unless it means effort, pain, difficulty.", "Theodore Roosevelt, Labor Day speech, 1903"],
  ["There is no labor from which most people shrink as they do from that of sustained and consecutive thought; it is the hardest work in the world.", "Wallace D. Wattles, The Science of Getting Rich, 1910"],
  ["Live in day-tight compartments.", "William Osler, A Way of Life, 1913"],
  ["Perfection is finally attained not when there is no longer anything to add, but when there is no longer anything to take away.", "Antoine de Saint-Exupéry, Wind, Sand and Stars"],
  ["Never give in, never give in, never, never, never, never, in nothing, great or small, large or petty.", "Winston Churchill, Harrow School, 1941"],
  ["All we have to decide is what to do with the time that is given us.", "Gandalf in J.R.R. Tolkien, The Fellowship of the Ring"],
  ["Work expands so as to fill the time available for its completion.", "C. Northcote Parkinson, The Economist, 1955"],
  ["Everything can be taken from a man but one thing: the last of the human freedoms, to choose one's attitude in any given set of circumstances.", "Viktor Frankl, Man's Search for Meaning"],
  ["You must do the thing you think you cannot do.", "Eleanor Roosevelt, You Learn by Living"],
  ["Until we can manage time, we can manage nothing else.", "Peter Drucker, The Effective Executive"],
  ["Effective executives do not start with their tasks. They start with their time.", "Peter Drucker, The Effective Executive"],
  ["Effective executives do first things first and they do one thing at a time.", "Peter Drucker, The Effective Executive"],
  ["There is nothing so useless as doing efficiently that which should not be done at all.", "Peter Drucker, Harvard Business Review, 1963"],
  ["We live in constant tension between the urgent and the important.", "Charles Hummel, Tyranny of the Urgent"],
  ["It always takes longer than you expect, even when you take into account Hofstadter's Law.", "Douglas Hofstadter, Gödel, Escher, Bach"],
  ["Begin with the end in mind.", "Stephen Covey, The 7 Habits of Highly Effective People"],
  ["The key is not to prioritize what's on your schedule, but to schedule your priorities.", "Stephen Covey, The 7 Habits of Highly Effective People"],
  ["How we spend our days is, of course, how we spend our lives.", "Annie Dillard, The Writing Life"],
  ["Tell me, what is it you plan to do with your one wild and precious life?", "Mary Oliver, The Summer Day"],
  ["Be quick, but don't hurry.", "John Wooden"],
  ["You miss 100% of the shots you don't take.", "Wayne Gretzky, 1983"],
  ["Focusing is about saying no.", "Steve Jobs, 1997"],
  ["Your time is limited, so don't waste it living someone else's life.", "Steve Jobs, Stanford, 2005"],

  // David Allen, Getting Things Done
  ["Things rarely get stuck because of lack of time. They get stuck because the doing of them has not been defined.", "David Allen, Getting Things Done"],
  ["You don't actually do a project; you can only do action steps related to it.", "David Allen, Getting Things Done"],
  ["If an action will take less than two minutes, it should be done at the moment it is defined.", "David Allen, Getting Things Done"],
  ["Use your mind to think about things, rather than think of them.", "David Allen, Getting Things Done"],
  ["Anything that causes you to overreact or underreact can control you, and often does.", "David Allen, Getting Things Done"],
].map(([text, who]) => ({ text, who }));

export const randomQuote = () => QUOTES[Math.floor(Math.random() * QUOTES.length)];

const decks = new Map();

function getDeck(spot) {
  if (!decks.has(spot)) {
    const order = QUOTES.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    decks.set(spot, { order, pos: 0 });
  }
  return decks.get(spot);
}

export function quoteState(spot) {
  const deck = getDeck(spot);
  return { quote: QUOTES[deck.order[deck.pos % deck.order.length]], pos: deck.pos };
}

export function stepQuote(spot, delta) {
  const deck = getDeck(spot);
  deck.pos = Math.max(0, deck.pos + delta);
}
