import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Clock, Smile, Hand, Heart, Briefcase, Coffee, Plane, Leaf, Trophy } from 'lucide-react';

/*
 * The emoji picker in the message box: a search box, "Frequently used" (the ones you pick most, kept on this
 * device) and the emoji in groups, with a tab to jump to each group. Each emoji has words to find it by.
 */
const RAW = {
  'Smileys & people': `😀 grin smile happy|😃 smile happy joy|😄 smile laugh happy|😁 grin beam|😆 laugh lol|😅 sweat smile phew|🤣 rofl rolling laugh|😂 joy tears laugh lol|🙂 slight smile|🙃 upside down silly|😉 wink|😊 blush smile happy|😇 angel halo innocent|🥰 love hearts|😍 heart eyes love|🤩 star struck wow|😘 kiss love|😗 kiss|😚 kiss blush|😋 yum tasty|😛 tongue|😜 wink tongue crazy|🤪 zany crazy|😝 tongue squint|🤑 money rich|🤗 hug|🤭 oops giggle|🤫 shush quiet secret|🤔 think hmm|🤐 zip quiet|🤨 raised eyebrow doubt|😐 neutral meh|😑 expressionless|😶 no mouth silent|😏 smirk|😒 unamused|🙄 eye roll|😬 grimace awkward|😌 relieved calm|😔 pensive sad|😪 sleepy|🤤 drool|😴 sleep tired zzz|😷 mask sick|🤒 sick fever|🤕 hurt bandage|🤢 nausea sick|🤮 vomit|🥵 hot|🥶 cold freezing|🥴 woozy dizzy|😵 dizzy|🤯 mind blown shocked|🤠 cowboy|🥳 party celebrate|😎 cool sunglasses|🤓 nerd geek|🧐 monocle curious|😕 confused|😟 worried|🙁 frown sad|😮 wow surprised open mouth|😯 hushed surprised|😲 astonished shocked|😳 flushed embarrassed|🥺 pleading puppy eyes please|😦 frown open|😧 anguished|😨 fear scared|😰 anxious sweat|😥 sad relieved|😢 cry sad tear|😭 sob crying|😱 scream scared|😖 confounded|😣 persevere|😞 disappointed|😓 sweat downcast|😩 weary tired|😫 tired|🥱 yawn bored|😤 triumph huff angry|😡 angry rage mad|😠 angry mad|🤬 swearing cursing|😈 devil smile|👿 devil angry|💀 skull dead lol|💩 poop|🤡 clown|👻 ghost|👽 alien|🤖 robot bot|😺 cat smile|🙈 see no evil monkey|🙉 hear no evil|🙊 speak no evil`,
  'Hands & body': `👍 thumbs up yes ok like good|👎 thumbs down no dislike|👌 ok perfect|✌️ peace victory|🤞 fingers crossed luck|🤟 love you|🤘 rock|🤙 call me|👈 point left|👉 point right|👆 point up|👇 point down|☝️ index up|✋ raised hand stop high five|🤚 back hand|🖐️ hand fingers|🖖 vulcan|👋 wave hello hi bye|👏 clap applause well done|🙌 raised hands hooray celebrate|👐 open hands|🤲 palms up|🤝 handshake deal agree|🙏 pray please thanks namaste|✍️ writing|💪 muscle strong flex|🦾 strong arm|👀 eyes look see watching|👁️ eye|🧠 brain smart think|🫡 salute|🫶 heart hands love|🤷 shrug dunno|🤦 facepalm|🙋 raise hand question|🙇 bow sorry thanks|💁 tip info|🏃 run running hurry|🚶 walk|🕺 dance|💃 dance party|👨‍💻 developer coder laptop man|👩‍💻 developer coder laptop woman|🧑‍💼 office worker|👨‍💼 businessman|👩‍💼 businesswoman`,
  'Hearts & symbols': `❤️ heart love red|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🖤 black heart|🤍 white heart|🤎 brown heart|💔 broken heart|❣️ heart exclamation|💕 two hearts love|💞 revolving hearts|💓 beating heart|💗 growing heart|💖 sparkling heart|💘 cupid|💯 hundred perfect 100|💢 anger|💥 boom collision|💫 dizzy star|💦 sweat drops|💨 dash fast|🕳️ hole|💬 speech chat comment|💭 thought|💤 zzz sleep|✅ check done yes tick|☑️ checkbox|✔️ check mark|❌ cross no wrong|❎ cross box|➕ plus add|➖ minus|➗ divide|❓ question|❔ question white|❗ exclamation important|‼️ double exclamation|⚠️ warning alert caution|🚫 no prohibited forbidden|⛔ no entry stop|🔴 red circle|🟠 orange circle|🟡 yellow circle|🟢 green circle|🔵 blue circle|🟣 purple circle|⚫ black circle|⚪ white circle|🔺 red triangle up|🔻 red triangle down|⭐ star|🌟 glowing star|✨ sparkles new shiny|⚡ lightning zap fast|🔥 fire hot lit|🎯 target goal bullseye|🔔 bell notification|🔕 mute bell|🆕 new|🆗 ok|🆒 cool|🔝 top|1️⃣ one 1|2️⃣ two 2|3️⃣ three 3|4️⃣ four 4|5️⃣ five 5|🔟 ten 10`,
  'Work & objects': `💼 briefcase work job|📁 folder files|📂 open folder|📄 page document|📃 page curl|📑 bookmark tabs|📊 bar chart stats report|📈 chart up growth increase|📉 chart down decrease|📋 clipboard list|📌 pin pushpin|📍 location pin|📎 paperclip attach|✂️ scissors cut|🖊️ pen|✏️ pencil edit|📝 memo note write|📅 calendar date|📆 calendar|🗓️ calendar spiral|⏰ alarm clock time|⏱️ stopwatch timer|⌛ hourglass wait|⏳ hourglass waiting|📞 phone call|☎️ telephone|📱 mobile phone|💻 laptop computer|🖥️ desktop computer|⌨️ keyboard|🖱️ mouse|🖨️ printer|💾 floppy save|💿 disc|📷 camera photo|🎥 movie camera video|📹 video camera|🎙️ microphone|🎧 headphones|📢 loudspeaker announce|📣 megaphone|📧 email mail|✉️ envelope letter|📨 incoming mail|📩 envelope arrow|📤 outbox send|📥 inbox receive|📦 package box|🏷️ label tag|🔑 key|🔒 lock locked secure|🔓 unlock|🛠️ tools fix|🔧 wrench fix|🔨 hammer build|⚙️ gear settings|🧰 toolbox|💡 idea bulb light|🔍 search magnify|🔎 search|💰 money bag|💵 dollar cash|💳 credit card|🧾 receipt bill|🏦 bank|🚀 rocket launch ship|🎉 party tada celebrate|🎊 confetti|🎁 gift present|🏆 trophy winner|🥇 gold medal first|🥈 silver medal second|🥉 bronze medal third|🎓 graduation|📚 books study|📖 book read|🗂️ dividers|🗃️ card box|🗑️ trash bin delete`,
  'Food & drink': `☕ coffee tea hot|🍵 tea|🧋 bubble tea|🥤 cup drink|🍺 beer|🍻 cheers beers|🥂 cheers champagne|🍷 wine|🍕 pizza|🍔 burger|🍟 fries|🌭 hot dog|🌮 taco|🌯 burrito|🥪 sandwich|🍜 noodles ramen|🍝 pasta|🍛 curry rice|🍚 rice|🍣 sushi|🥗 salad|🍿 popcorn|🍩 donut|🍪 cookie|🎂 birthday cake|🍰 cake|🧁 cupcake|🍫 chocolate|🍬 candy|🍭 lollipop|🍦 ice cream|🍎 apple|🍌 banana|🍉 watermelon|🍇 grapes|🍓 strawberry|🥭 mango|🍍 pineapple|🥑 avocado|🌶️ chili hot|🥐 croissant|🍞 bread|🧀 cheese|🥚 egg|🍳 cooking egg|🥞 pancakes|🍗 chicken|🥩 meat|🍤 shrimp|🥟 dumpling samosa`,
  'Travel & places': `✈️ plane flight travel|🚗 car|🚕 taxi|🚌 bus|🚆 train|🚇 metro|🚲 bike bicycle|🛵 scooter|🏍️ motorcycle|🚢 ship|⛵ boat|🚁 helicopter|🛫 departure|🛬 arrival|🏠 home house|🏡 house garden|🏢 office building|🏬 department store|🏥 hospital|🏫 school|🏨 hotel|🏛️ classical building|⛪ church|🕌 mosque|🛕 temple|🗼 tower|🗽 statue liberty|🏖️ beach|🏝️ island|🏔️ mountain|⛰️ mountain|🌋 volcano|🗺️ map|🧭 compass|🌍 earth globe world|🌎 earth americas|🌏 earth asia|🌐 globe internet web|🌃 night city|🌆 cityscape dusk|🌅 sunrise|🌄 sunrise mountains|🎡 ferris wheel|🎢 roller coaster`,
  'Animals & nature': `🐶 dog puppy|🐱 cat kitten|🐭 mouse|🐹 hamster|🐰 rabbit bunny|🦊 fox|🐻 bear|🐼 panda|🐨 koala|🐯 tiger|🦁 lion|🐮 cow|🐷 pig|🐸 frog|🐵 monkey|🐔 chicken|🐧 penguin|🐦 bird|🦅 eagle|🦉 owl|🐴 horse|🦄 unicorn|🐝 bee|🦋 butterfly|🐌 snail|🐢 turtle|🐍 snake|🐙 octopus|🐬 dolphin|🐳 whale|🦈 shark|🐘 elephant|🦒 giraffe|🐪 camel|🌸 cherry blossom flower|🌹 rose flower|🌻 sunflower|🌼 blossom|🌷 tulip|🌱 seedling grow|🌿 herb leaf|🍀 four leaf clover luck|🍁 maple leaf|🌳 tree|🌴 palm tree|🌵 cactus|☀️ sun sunny|🌤️ sun cloud|⛅ partly cloudy|🌧️ rain|⛈️ storm thunder|❄️ snow cold|☃️ snowman|🌈 rainbow|🌙 moon night|⭐ star|🌊 wave sea water|💧 drop water`,
  'Activities': `⚽ football soccer|🏀 basketball|🏈 american football|⚾ baseball|🎾 tennis|🏐 volleyball|🏏 cricket|🏓 ping pong table tennis|🏸 badminton|🥊 boxing|🏋️ weight lifting gym|🚴 cycling|🏊 swimming|🧘 yoga meditate|🎮 game controller gaming|🕹️ joystick|🎲 dice game|♟️ chess|🎯 dart target|🎳 bowling|🎨 art paint|🎭 theatre drama|🎬 clapper movie film|🎤 microphone sing karaoke|🎵 music note|🎶 music notes|🎸 guitar|🎹 piano|🥁 drum|🎺 trumpet|🎻 violin|🎟️ ticket|🏅 medal|🎈 balloon party|🎆 fireworks|🎇 sparkler|🪔 diya diwali lamp|🧨 firecracker`,
};
const CATS = Object.entries(RAW).map(([name, s]) => ({ name, items: s.split('|').map((x) => { const i = x.indexOf(' '); return { e: x.slice(0, i), words: x.slice(i + 1) }; }) }));
const ALL = CATS.flatMap((c) => c.items);
const ICONS = { 'Smileys & people': Smile, 'Hands & body': Hand, 'Hearts & symbols': Heart, 'Work & objects': Briefcase, 'Food & drink': Coffee, 'Travel & places': Plane, 'Animals & nature': Leaf, Activities: Trophy };

const FREQ_KEY = 'chatEmojiUse';
const readFreq = () => { try { return JSON.parse(localStorage.getItem(FREQ_KEY) || '{}') || {}; } catch { return {}; } };
const DEFAULT_FREQ = ['👍', '❤️', '😂', '🙏', '✅', '👀', '🎉', '🔥'];

export default function EmojiPicker({ onPick, onClose }) {
  const [q, setQ] = useState('');
  const boxRef = useRef(null);
  const listRef = useRef(null);
  const searchRef = useRef(null);
  useEffect(() => { searchRef.current?.focus(); }, []);
  useEffect(() => {
    const away = (e) => { if (boxRef.current && !boxRef.current.contains(e.target) && !e.target.closest?.('[data-emoji-button]')) onClose(); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('mousedown', away);
    window.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('keydown', key, true); };
  }, [onClose]);

  const frequent = useMemo(() => {
    const f = readFreq();
    const top = Object.entries(f).sort((a, b) => b[1] - a[1]).map(([e]) => e).slice(0, 16);
    return top.length ? top : DEFAULT_FREQ;
  }, []);
  const found = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return null;
    return ALL.filter((x) => x.words.split(' ').some((w) => w.startsWith(t)) || x.words.includes(t));
  }, [q]);

  const pick = (e) => {
    const f = readFreq();
    f[e] = (f[e] || 0) + 1;
    try { localStorage.setItem(FREQ_KEY, JSON.stringify(f)); } catch { /* full */ }
    onPick(e);
  };
  const jump = (name) => listRef.current?.querySelector(`[data-cat="${name}"]`)?.scrollIntoView({ block: 'start' });

  const btn = 'h-9 w-9 flex items-center justify-center rounded-md text-[22px] hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer';
  const head = 'sticky top-0 z-10 px-1 py-1.5 text-[13px] font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800';
  const grid = (items) => <div className="grid grid-cols-9 gap-0.5">{items.map((x) => <button key={x.e} type="button" className={btn} title={x.words.split(' ')[0]} aria-label={`Insert ${x.e} ${x.words.split(' ')[0]}`} onClick={() => pick(x.e)}>{x.e}</button>)}</div>;

  return (
    <div ref={boxRef} role="dialog" aria-label="Emoji" className="absolute bottom-full mb-2 left-0 z-30 w-[372px] max-w-[calc(100vw-2rem)] rounded-xl bg-white dark:bg-slate-800 shadow-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
      <div className="flex items-center gap-0.5 px-2 pt-2 border-b border-slate-200 dark:border-slate-700" role="tablist" aria-label="Emoji groups">
        <button type="button" onClick={() => { setQ(''); listRef.current?.scrollTo({ top: 0 }); searchRef.current?.focus(); }} className="w-9 h-9 flex items-center justify-center rounded-t-md text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer" aria-label="Search and frequently used" title="Frequently used"><Clock size={17} /></button>
        {CATS.map((c) => { const I = ICONS[c.name]; return <button key={c.name} type="button" onClick={() => { setQ(''); requestAnimationFrame(() => jump(c.name)); }} className="w-9 h-9 flex items-center justify-center rounded-t-md text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer" aria-label={c.name} title={c.name}><I size={17} /></button>; })}
      </div>
      <div className="p-2">
        <label className="flex items-center gap-2 h-9 px-2.5 rounded-lg border-2 border-slate-200 focus-within:border-brand-500 dark:border-slate-600">
          <Search size={15} className="text-slate-500" aria-hidden="true" />
          <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search all emoji" aria-label="Search all emoji"
            className="flex-1 min-w-0 bg-transparent outline-none text-[14px] text-slate-900 dark:text-white placeholder:text-slate-500" />
        </label>
      </div>
      <div ref={listRef} className="h-64 overflow-y-auto px-2 pb-2">
        {found ? (
          found.length ? <>{<p className={head}>Results</p>}{grid(found)}</> : <p className="py-10 text-center text-sm text-slate-500">No emoji found for “{q}”</p>
        ) : (
          <>
            <p className={head}>Frequently used</p>
            {grid(frequent.map((e) => ALL.find((x) => x.e === e) || { e, words: 'emoji' }))}
            {CATS.map((c) => <div key={c.name} data-cat={c.name}><p className={head}>{c.name}</p>{grid(c.items)}</div>)}
          </>
        )}
      </div>
    </div>
  );
}
