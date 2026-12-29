import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";

// Curated set of commonly used emojis with search keywords. Each entry is
// [emoji, keywords].
const EMOJI_CATEGORIES = [
  {
    id: "smileys",
    label: "Smileys",
    icon: "😀",
    emojis: [
      ["😀", "grin smile happy"],
      ["😃", "smiley happy joy"],
      ["😄", "smile happy laugh"],
      ["😁", "grin beaming"],
      ["😆", "laugh satisfied happy"],
      ["😅", "sweat smile nervous"],
      ["🤣", "rofl rolling laugh"],
      ["😂", "joy tears laugh"],
      ["🙂", "slight smile"],
      ["🙃", "upside down"],
      ["😉", "wink"],
      ["😊", "blush smile"],
      ["😇", "innocent angel halo"],
      ["🥰", "love hearts smile"],
      ["😍", "heart eyes love"],
      ["🤩", "star struck excited"],
      ["😘", "kiss heart"],
      ["😗", "kiss"],
      ["😚", "kiss blush"],
      ["😋", "yum tasty tongue"],
      ["😛", "tongue"],
      ["😜", "wink tongue silly"],
      ["🤪", "zany crazy"],
      ["🤨", "raised eyebrow suspicious"],
      ["🧐", "monocle hmm"],
      ["🤓", "nerd glasses"],
      ["😎", "cool sunglasses"],
      ["🥳", "party celebrate"],
      ["🥺", "pleading puppy eyes"],
      ["😏", "smirk"],
      ["😒", "unamused meh"],
      ["😞", "disappointed sad"],
      ["😔", "pensive sad"],
      ["😟", "worried"],
      ["😕", "confused"],
      ["🙁", "frown sad"],
      ["😣", "persevere"],
      ["😖", "confounded"],
      ["😫", "tired"],
      ["😩", "weary"],
      ["🥺", "pleading"],
      ["😢", "cry sad tear"],
      ["😭", "sob crying"],
      ["😤", "triumph huff"],
      ["😠", "angry"],
      ["😡", "rage mad"],
      ["🤬", "cursing swearing"],
      ["😱", "scream shock"],
      ["😨", "fearful scared"],
      ["😰", "anxious sweat"],
      ["😥", "sad relieved"],
      ["😓", "downcast sweat"],
      ["🤗", "hug hugging"],
      ["🤔", "thinking hmm"],
      ["🤭", "hand over mouth"],
      ["🤫", "shush quiet"],
      ["🤥", "liar"],
      ["😶", "speechless"],
      ["😐", "neutral"],
      ["😑", "expressionless"],
      ["😬", "grimace awkward"],
      ["🙄", "eye roll"],
      ["😯", "hushed surprised"],
      ["😲", "astonished wow"],
      ["😴", "sleeping sleep"],
      ["🤤", "drool"],
      ["😪", "sleepy"],
      ["😵", "dizzy dead"],
      ["🤯", "mind blown"],
      ["🥴", "woozy drunk"],
      ["🤠", "cowboy"],
      ["🥸", "disguise"],
      ["😷", "mask sick"],
      ["🤒", "sick thermometer"],
      ["🤕", "hurt bandage"],
      ["🤢", "nauseated sick"],
      ["🤮", "vomit"],
      ["🥶", "cold freezing"],
      ["🥵", "hot"],
      ["🤡", "clown"],
      ["👻", "ghost"],
      ["💀", "skull dead"],
      ["👽", "alien"],
      ["🤖", "robot"],
      ["😺", "cat smile"],
      ["😹", "cat joy"],
      ["😻", "cat heart eyes"],
      ["😼", "cat smirk"],
      ["🙈", "see no evil monkey"],
      ["🙉", "hear no evil monkey"],
      ["🙊", "speak no evil monkey"],
    ],
  },
  {
    id: "gestures",
    label: "Gestures",
    icon: "👍",
    emojis: [
      ["👍", "thumbs up like yes"],
      ["👎", "thumbs down dislike no"],
      ["👌", "ok okay"],
      ["🤌", "pinched fingers"],
      ["🤏", "pinch small"],
      ["✌️", "victory peace"],
      ["🤞", "fingers crossed luck"],
      ["🫰", "finger heart"],
      ["🤟", "love you"],
      ["🤘", "rock on"],
      ["🤙", "call me"],
      ["👈", "point left"],
      ["👉", "point right"],
      ["👆", "point up"],
      ["👇", "point down"],
      ["☝️", "point up one"],
      ["✋", "raised hand stop"],
      ["🤚", "raised back hand"],
      ["🖐️", "hand fingers"],
      ["🖖", "vulcan"],
      ["👋", "wave hello hi bye"],
      ["🤝", "handshake deal"],
      ["🙏", "pray thanks please"],
      ["✍️", "writing"],
      ["💪", "muscle strong"],
      ["🦾", "mechanical arm"],
      ["👏", "clap applause"],
      ["🙌", "raise hands celebrate"],
      ["👐", "open hands"],
      ["🤲", "palms up"],
      ["🫶", "heart hands"],
      ["🤜", "fist right"],
      ["🤛", "fist left"],
      ["👊", "punch fist bump"],
      ["✊", "raised fist"],
      ["🤘", "rock"],
      ["👀", "eyes look"],
      ["👁️", "eye"],
      ["👅", "tongue"],
      ["👄", "lips"],
      ["🧠", "brain"],
      ["🫀", "heart organ"],
      ["🫁", "lungs"],
      ["🦴", "bone"],
      ["👶", "baby"],
      ["🧒", "child"],
      ["👦", "boy"],
      ["👧", "girl"],
      ["🧑", "person"],
      ["👨", "man"],
      ["👩", "woman"],
      ["🧓", "older person"],
      ["👴", "old man"],
      ["👵", "old woman"],
      ["👮", "police"],
      ["🕵️", "detective"],
      ["💂", "guard"],
      ["👷", "worker"],
      ["🤴", "prince"],
      ["👸", "princess"],
      ["🦸", "superhero"],
      ["🦹", "supervillain"],
      ["🧙", "wizard"],
      ["🧚", "fairy"],
      ["🧛", "vampire"],
      ["🧜", "mermaid"],
      ["🧝", "elf"],
      ["🧞", "genie"],
      ["🧟", "zombie"],
      ["🕺", "dancer man"],
      ["💃", "dancer woman"],
      ["👯", "people dancing"],
      ["🧘", "meditate yoga"],
      ["🛌", "sleeping bed"],
    ],
  },
  {
    id: "hearts",
    label: "Hearts",
    icon: "❤️",
    emojis: [
      ["❤️", "red heart love"],
      ["🧡", "orange heart"],
      ["💛", "yellow heart"],
      ["💚", "green heart"],
      ["💙", "blue heart"],
      ["💜", "purple heart"],
      ["🖤", "black heart"],
      ["🤍", "white heart"],
      ["🤎", "brown heart"],
      ["💔", "broken heart"],
      ["❣️", "heart exclamation"],
      ["💕", "two hearts"],
      ["💞", "revolving hearts"],
      ["💓", "beating heart"],
      ["💗", "growing heart"],
      ["💖", "sparkling heart"],
      ["💘", "heart arrow cupid"],
      ["💝", "heart gift"],
      ["💟", "heart decoration"],
      ["♥️", "heart suit"],
      ["💋", "kiss mark lips"],
      ["💌", "love letter"],
      ["💍", "ring engagement"],
      ["💐", "bouquet flowers"],
      ["🌹", "rose flower"],
      ["🌷", "tulip flower"],
      ["🌺", "hibiscus flower"],
      ["🌸", "cherry blossom"],
      ["💯", "hundred perfect"],
      ["💢", "anger symbol"],
      ["💥", "boom collision"],
      ["💫", "dizzy star"],
      ["💦", "sweat droplets"],
      ["💨", "dash wind"],
      ["🕳️", "hole"],
      ["💬", "speech bubble message"],
      ["💭", "thought bubble"],
      ["💤", "zzz sleep"],
    ],
  },
  {
    id: "nature",
    label: "Nature",
    icon: "🐶",
    emojis: [
      ["🐶", "dog puppy"],
      ["🐱", "cat kitten"],
      ["🐭", "mouse"],
      ["🐹", "hamster"],
      ["🐰", "rabbit bunny"],
      ["🦊", "fox"],
      ["🐻", "bear"],
      ["🐼", "panda"],
      ["🐨", "koala"],
      ["🐯", "tiger"],
      ["🦁", "lion"],
      ["🐮", "cow"],
      ["🐷", "pig"],
      ["🐸", "frog"],
      ["🐵", "monkey"],
      ["🐔", "chicken"],
      ["🐧", "penguin"],
      ["🐦", "bird"],
      ["🐤", "chick baby"],
      ["🦆", "duck"],
      ["🦅", "eagle"],
      ["🦉", "owl"],
      ["🦄", "unicorn"],
      ["🐝", "bee"],
      ["🦋", "butterfly"],
      ["🐌", "snail"],
      ["🐞", "ladybug"],
      ["🐢", "turtle"],
      ["🐍", "snake"],
      ["🐙", "octopus"],
      ["🦀", "crab"],
      ["🐬", "dolphin"],
      ["🐳", "whale"],
      ["🦈", "shark"],
      ["🐊", "crocodile"],
      ["🦕", "dinosaur"],
      ["🦖", "trex"],
      ["🌵", "cactus"],
      ["🎄", "christmas tree"],
      ["🌲", "evergreen tree"],
      ["🌳", "tree"],
      ["🌴", "palm tree"],
      ["🌱", "seedling plant"],
      ["🌿", "herb leaf"],
      ["🍀", "four leaf clover luck"],
      ["🍁", "maple leaf"],
      ["🍂", "fallen leaf"],
      ["🌻", "sunflower"],
      ["🌼", "blossom"],
      ["🌞", "sun face"],
      ["🌙", "moon night"],
      ["⭐", "star"],
      ["🌟", "glowing star"],
      ["✨", "sparkles magic"],
      ["⚡", "lightning bolt"],
      ["🔥", "fire hot"],
      ["💧", "droplet water"],
      ["🌊", "water wave"],
      ["🌈", "rainbow"],
      ["☀️", "sun sunny"],
      ["⛅", "cloud sun"],
      ["☁️", "cloud"],
      ["🌧️", "rain"],
      ["⛈️", "thunderstorm"],
      ["❄️", "snowflake cold"],
      ["☃️", "snowman"],
      ["🌍", "earth globe"],
      ["🌑", "new moon"],
      ["🌕", "full moon"],
      ["🪐", "saturn planet"],
    ],
  },
  {
    id: "food",
    label: "Food",
    icon: "🍕",
    emojis: [
      ["🍎", "apple fruit"],
      ["🍐", "pear"],
      ["🍊", "orange tangerine"],
      ["🍋", "lemon"],
      ["🍌", "banana"],
      ["🍉", "watermelon"],
      ["🍇", "grapes"],
      ["🍓", "strawberry"],
      ["🫐", "blueberries"],
      ["🍒", "cherries"],
      ["🍑", "peach"],
      ["🥭", "mango"],
      ["🍍", "pineapple"],
      ["🥥", "coconut"],
      ["🥝", "kiwi"],
      ["🍅", "tomato"],
      ["🥑", "avocado"],
      ["🥦", "broccoli"],
      ["🥕", "carrot"],
      ["🌽", "corn"],
      ["🥔", "potato"],
      ["🍞", "bread"],
      ["🥐", "croissant"],
      ["🥖", "baguette"],
      ["🧀", "cheese"],
      ["🥚", "egg"],
      ["🍳", "cooking egg"],
      ["🥞", "pancakes"],
      ["🧇", "waffle"],
      ["🥓", "bacon"],
      ["🍔", "burger hamburger"],
      ["🍟", "fries"],
      ["🍕", "pizza"],
      ["🌭", "hotdog"],
      ["🥪", "sandwich"],
      ["🌮", "taco"],
      ["🌯", "burrito"],
      ["🥙", "pita"],
      ["🍜", "noodles ramen"],
      ["🍝", "spaghetti pasta"],
      ["🍣", "sushi"],
      ["🍱", "bento"],
      ["🍛", "curry rice"],
      ["🍚", "rice"],
      ["🍤", "shrimp"],
      ["🍦", "ice cream"],
      ["🍩", "donut"],
      ["🍪", "cookie"],
      ["🎂", "birthday cake"],
      ["🍰", "cake slice"],
      ["🧁", "cupcake"],
      ["🍫", "chocolate"],
      ["🍬", "candy"],
      ["🍭", "lollipop"],
      ["🍯", "honey"],
      ["☕", "coffee tea cup"],
      ["🍵", "tea"],
      ["🧋", "bubble tea"],
      ["🥤", "soda cup"],
      ["🍺", "beer"],
      ["🍻", "cheers beer"],
      ["🥂", "champagne cheers"],
      ["🍷", "wine"],
      ["🍸", "cocktail"],
      ["🥛", "milk"],
      ["🍽️", "plate cutlery"],
    ],
  },
  {
    id: "activities",
    label: "Activities",
    icon: "⚽",
    emojis: [
      ["⚽", "soccer football"],
      ["🏀", "basketball"],
      ["🏈", "football"],
      ["⚾", "baseball"],
      ["🎾", "tennis"],
      ["🏐", "volleyball"],
      ["🏉", "rugby"],
      ["🎱", "pool billiards"],
      ["🏓", "ping pong"],
      ["🏸", "badminton"],
      ["🥊", "boxing"],
      ["🥋", "martial arts"],
      ["⛳", "golf"],
      ["🏹", "archery"],
      ["🎣", "fishing"],
      ["🎽", "running shirt"],
      ["🎿", "ski"],
      ["🛷", "sled"],
      ["🥌", "curling"],
      ["🎯", "dart target"],
      ["🎮", "gaming controller"],
      ["🕹️", "joystick"],
      ["🎲", "dice"],
      ["♟️", "chess"],
      ["🎰", "slot machine"],
      ["🧩", "puzzle"],
      ["🎨", "art palette"],
      ["🎬", "clapper film"],
      ["🎤", "microphone sing"],
      ["🎧", "headphones"],
      ["🎼", "music score"],
      ["🎵", "music note"],
      ["🎶", "music notes"],
      ["🥁", "drum"],
      ["🎸", "guitar"],
      ["🎹", "piano keyboard"],
      ["🎺", "trumpet"],
      ["🎻", "violin"],
      ["🎭", "theater masks"],
      ["🎪", "circus"],
      ["🎉", "party popper celebration"],
      ["🎊", "confetti ball"],
      ["🎈", "balloon"],
      ["🎁", "gift present"],
      ["🎀", "ribbon"],
      ["🏆", "trophy win"],
      ["🥇", "gold medal first"],
      ["🥈", "silver medal"],
      ["🥉", "bronze medal"],
      ["🏅", "medal"],
      ["🎗️", "reminder ribbon"],
      ["🎟️", "ticket"],
      ["🎫", "admission ticket"],
    ],
  },
  {
    id: "travel",
    label: "Travel",
    icon: "✈️",
    emojis: [
      ["🚗", "car"],
      ["🚕", "taxi"],
      ["🚙", "suv"],
      ["🚌", "bus"],
      ["🚎", "trolleybus"],
      ["🏎️", "race car"],
      ["🚓", "police car"],
      ["🚑", "ambulance"],
      ["🚒", "fire engine"],
      ["🚚", "truck"],
      ["🚜", "tractor"],
      ["🏍️", "motorcycle"],
      ["🛵", "scooter"],
      ["🚲", "bicycle bike"],
      ["🛴", "kick scooter"],
      ["✈️", "airplane flight"],
      ["🛫", "takeoff"],
      ["🛬", "landing"],
      ["🚀", "rocket launch"],
      ["🛸", "ufo"],
      ["🚁", "helicopter"],
      ["⛵", "sailboat"],
      ["🚤", "speedboat"],
      ["🛳️", "ship"],
      ["⛴️", "ferry"],
      ["⚓", "anchor"],
      ["🚂", "train locomotive"],
      ["🚆", "train"],
      ["🚇", "metro"],
      ["🚊", "tram"],
      ["🚀", "rocket"],
      ["🗺️", "map"],
      ["🧭", "compass"],
      ["🏔️", "mountain snow"],
      ["⛰️", "mountain"],
      ["🌋", "volcano"],
      ["🏕️", "camping"],
      ["🏖️", "beach umbrella"],
      ["🏜️", "desert"],
      ["🏝️", "island"],
      ["🏠", "house home"],
      ["🏡", "house garden"],
      ["🏢", "office building"],
      ["🏥", "hospital"],
      ["🏦", "bank"],
      ["🏨", "hotel"],
      ["🏫", "school"],
      ["🏰", "castle"],
      ["🗼", "tokyo tower"],
      ["🗽", "statue liberty"],
      ["🌉", "bridge night"],
      ["🌃", "night city"],
      ["🌆", "city sunset"],
      ["🌇", "sunset"],
      ["🌅", "sunrise"],
      ["🏙️", "cityscape"],
    ],
  },
  {
    id: "objects",
    label: "Objects",
    icon: "💡",
    emojis: [
      ["⌚", "watch"],
      ["📱", "phone mobile"],
      ["💻", "laptop computer"],
      ["⌨️", "keyboard"],
      ["🖥️", "desktop"],
      ["🖨️", "printer"],
      ["🖱️", "mouse"],
      ["💾", "floppy save"],
      ["💿", "cd"],
      ["📀", "dvd"],
      ["📷", "camera"],
      ["📹", "video camera"],
      ["🎥", "movie camera"],
      ["📺", "tv television"],
      ["📻", "radio"],
      ["🎙️", "studio mic"],
      ["⏰", "alarm clock"],
      ["⏳", "hourglass"],
      ["⌛", "hourglass done"],
      ["📡", "satellite antenna"],
      ["🔋", "battery"],
      ["🔌", "plug"],
      ["💡", "light bulb idea"],
      ["🔦", "flashlight"],
      ["🕯️", "candle"],
      ["🧯", "fire extinguisher"],
      ["🛒", "shopping cart"],
      ["💰", "money bag"],
      ["💵", "dollar money"],
      ["💳", "credit card"],
      ["💎", "gem diamond"],
      ["⚖️", "balance scale"],
      ["🔧", "wrench"],
      ["🔨", "hammer"],
      ["🛠️", "tools"],
      ["⚙️", "gear settings"],
      ["🔗", "link"],
      ["📎", "paperclip"],
      ["📌", "pushpin"],
      ["📍", "round pin"],
      ["✂️", "scissors"],
      ["📏", "ruler"],
      ["📐", "triangle ruler"],
      ["📁", "folder"],
      ["📂", "open folder"],
      ["📅", "calendar"],
      ["📆", "calendar day"],
      ["📝", "memo note"],
      ["📖", "book open"],
      ["📚", "books"],
      ["📰", "newspaper"],
      ["🔖", "bookmark"],
      ["🔍", "search magnifying"],
      ["🔎", "magnifying right"],
      ["🔒", "lock secure"],
      ["🔓", "unlock"],
      ["🔑", "key"],
      ["🗝️", "old key"],
      ["🛡️", "shield"],
      ["🚪", "door"],
      ["🪟", "window"],
      ["🛏️", "bed"],
      ["🚿", "shower"],
      ["🛁", "bathtub"],
      ["🧹", "broom"],
      ["🧺", "basket"],
      ["🧻", "toilet paper"],
      ["🧼", "soap"],
      ["🪥", "toothbrush"],
      ["🛍️", "shopping bags"],
      ["🎓", "graduation cap"],
      ["👑", "crown"],
      ["🎩", "top hat"],
      ["🧢", "cap"],
      ["👒", "hat"],
      ["👓", "glasses"],
      ["🕶️", "sunglasses"],
      ["👔", "necktie"],
      ["👕", "t-shirt"],
      ["👗", "dress"],
      ["👟", "sneaker"],
      ["👠", "heels"],
      ["👞", "shoe"],
      ["👜", "handbag"],
      ["🎒", "backpack"],
      ["☂️", "umbrella"],
      ["🧳", "luggage"],
    ],
  },
  {
    id: "symbols",
    label: "Symbols",
    icon: "✅",
    emojis: [
      ["✅", "check done yes"],
      ["❌", "cross no wrong"],
      ["⭕", "circle"],
      ["🚫", "prohibited no"],
      ["⚠️", "warning"],
      ["❗", "exclamation"],
      ["❓", "question"],
      ["❕", "question white"],
      ["‼️", "double exclamation"],
      ["⁉️", "exclamation question"],
      ["💲", "dollar"],
      ["♻️", "recycle"],
      ["🔞", "no underage"],
      ["📵", "no phones"],
      ["🚭", "no smoking"],
      ["🆗", "ok"],
      ["🆕", "new"],
      ["🆒", "cool"],
      ["🆓", "free"],
      ["🆙", "up"],
      ["🆘", "sos help"],
      ["🔴", "red circle"],
      ["🟠", "orange circle"],
      ["🟡", "yellow circle"],
      ["🟢", "green circle"],
      ["🔵", "blue circle"],
      ["🟣", "purple circle"],
      ["⚫", "black circle"],
      ["⚪", "white circle"],
      ["🔺", "triangle up"],
      ["🔻", "triangle down"],
      ["🔶", "diamond orange"],
      ["🔷", "diamond blue"],
      ["▶️", "play"],
      ["⏸️", "pause"],
      ["⏹️", "stop"],
      ["⏭️", "next"],
      ["⏮️", "previous"],
      ["🔄", "refresh"],
      ["🔁", "repeat"],
      ["🔀", "shuffle"],
      ["➕", "plus add"],
      ["➖", "minus"],
      ["✖️", "multiply"],
      ["➗", "divide"],
      ["🟰", "equals"],
      ["♾️", "infinity"],
      ["〰️", "wavy"],
      ["©️", "copyright"],
      ["®️", "registered"],
      ["™️", "trademark"],
      ["#️⃣", "hash"],
      ["*️⃣", "asterisk"],
      ["0️⃣", "zero"],
      ["1️⃣", "one"],
      ["2️⃣", "two"],
      ["3️⃣", "three"],
      ["4️⃣", "four"],
      ["5️⃣", "five"],
      ["6️⃣", "six"],
      ["7️⃣", "seven"],
      ["8️⃣", "eight"],
      ["9️⃣", "nine"],
      ["🔟", "ten"],
    ],
  },
];

const RECENT_KEY = "rtc_recent_emojis";
const MAX_RECENT = 16;

function loadRecent() {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item) => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export default function EmojiPicker({ onSelect, onClose }) {
  const [activeCategory, setActiveCategory] = useState("smileys");
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState(loadRecent);
  const searchRef = useRef(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const seen = new Set();
    const results = [];
    for (const category of EMOJI_CATEGORIES) {
      for (const [emoji, keywords] of category.emojis) {
        if (seen.has(emoji)) continue;
        if (keywords.includes(q) || emoji === q) {
          seen.add(emoji);
          results.push(emoji);
        }
      }
    }
    return results;
  }, [query]);

  const activeEmojis = useMemo(() => {
    if (searchResults) return searchResults;
    if (activeCategory === "recent") return recent;
    const category = EMOJI_CATEGORIES.find((c) => c.id === activeCategory);
    if (!category) return [];
    const seen = new Set();
    return category.emojis
      .map(([emoji]) => emoji)
      .filter((emoji) => (seen.has(emoji) ? false : (seen.add(emoji), true)));
  }, [activeCategory, recent, searchResults]);

  const handlePick = (emoji) => {
    setRecent((prev) => {
      const next = [emoji, ...prev.filter((e) => e !== emoji)].slice(
        0,
        MAX_RECENT
      );
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage failures (private mode / quota).
      }
      return next;
    });
    onSelect(emoji);
  };

  const tabs = [
    ...(recent.length > 0
      ? [{ id: "recent", label: "Recent", icon: "🕘" }]
      : []),
    ...EMOJI_CATEGORIES.map(({ id, label, icon }) => ({ id, label, icon })),
  ];

  return (
    <div
      className="absolute bottom-12 right-0 z-50 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose?.();
        }
      }}
    >
      <div className="flex items-center gap-2 p-2.5 border-b border-slate-800">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search emojis..."
            className="w-full bg-slate-800/80 border border-slate-700/70 rounded-lg py-1.5 pl-8 pr-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors flex-none"
          title="Close emoji picker"
          aria-label="Close emoji picker"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!query.trim() && (
        <div className="flex items-center gap-0.5 px-2 py-1.5 border-b border-slate-800 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveCategory(tab.id)}
              title={tab.label}
              aria-label={tab.label}
              aria-pressed={activeCategory === tab.id}
              className={`w-8 h-8 rounded-lg text-base flex items-center justify-center flex-none cursor-pointer transition-colors ${
                activeCategory === tab.id
                  ? "bg-blue-600/30 ring-1 ring-blue-500"
                  : "hover:bg-slate-800"
              }`}
            >
              {tab.icon}
            </button>
          ))}
        </div>
      )}

      <div className="h-56 overflow-y-auto p-2">
        {activeEmojis.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 text-center px-4">
            {searchResults
              ? "No emojis match your search."
              : "No recent emojis yet."}
          </div>
        ) : (
          <div className="grid grid-cols-8 gap-0.5">
            {activeEmojis.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handlePick(emoji)}
                title={emoji}
                className="text-xl leading-none w-8 h-8 rounded-lg flex items-center justify-center hover:bg-slate-700 active:scale-90 transition-transform cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
