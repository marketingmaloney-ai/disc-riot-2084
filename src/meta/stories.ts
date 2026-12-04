import { JETT } from '../sim/characters';

/** One beat: a caption, or a speech bubble when `who` is set. */
export interface Line { who?: string; text: string }
export interface Story { intro: Line[]; rival: [Line, Line]; ending: Line[]; endingLow?: boolean; /** this run's own boss entrance (Jett's run) */ reveal?: Line[][] }
const say = (who: string, text: string): Line => ({ who, text });
const cap = (text: string): Line => ({ text });

export const STORIES: Record<string, Story> = {
  vega: {
    intro: [cap('MIAMI. Jett Riot bought the boardwalk and chained up the court she learned on.'), say('vega', 'That gate has my name scratched in it. Open it or I will.')],
    rival: [say('vega', 'Still all spark and no style, Roxy?'), say('roxy', 'Come closer and find out, pretty lady.')],
    ending: [cap('One kick and the gate comes down. Up and down the boardwalk, the neon wakes up.'), say('vega', 'Court is open, kids. First disc is on me.')],
  },
  kaito: {
    intro: [cap('NEO-TOKYO. His arm is the fastest in the world. Jett owns the patent, and the off switch.'), say('kaito', 'Nobody turns me off.')],
    rival: [say('kaito', 'They say you are quick. They have not seen me.'), say('nova', 'They say a lot of things. Try to keep up.')],
    ending: [cap('The kill switch looks very small in that hand.'), say('kaito', 'My arm. My speed. My rules.')],
  },
  roxy: {
    intro: [cap('RIO. Jett needed more power for his arena lights. He took it from her hillside.'), say('roxy', 'My grandmother is cooking by candle. You are going to pay for that.')],
    rival: [say('roxy', 'Try not to get burned, Vega.'), say('vega', 'Honey, chrome does not burn.')],
    ending: [cap('She throws the breaker. House by house, the whole hillside lights up.'), say('roxy', 'Good night, Jett. Good morning, Rio!')],
  },
  brick: {
    intro: [cap('GOLD COAST. Where the beach used to be there is a tower with JETT on top.'), say('brick', 'I learned to swim right there. Right under your parking lot.')],
    rival: [say('brick', 'You hit hard for a DJ.'), say('diesel', 'You talk slow for a wall. Let us dance.')],
    ending: [cap('It takes one man and one very long rope. The sign hits the sand like thunder.'), say('brick', 'Beach is open!')],
  },
  nova: {
    intro: [cap('SELENE CITY. Her crew built the best thrusters on the moon. Jett built a hoverboard out of them.'), say('nova', 'Those are ours. I am taking them off your board one bolt at a time.')],
    rival: [say('nova', 'Fastest hands on Earth? Cute planet.'), say('kaito', 'Faster than light. Ask around.')],
    ending: [cap('Four bolts, two skates, one very clear night.'), say('nova', 'See you on the dark side. I will be the streak.')],
    endingLow: true,
  },
  diesel: {
    intro: [cap('MEXICO CITY. The Riot has an anthem. He wrote it. His name is nowhere on it.'), say('diesel', 'You play my song every night. Tonight you pay the band.')],
    rival: [say('diesel', 'Big man. Big target.'), say('brick', 'Big talk. Let us see the big finish.')],
    ending: [cap('He drops the original. The stadium feels it before it hears it.'), say('diesel', 'Say my name. Louder!')],
  },
  saki: {
    intro: [cap('SEOUL. Jett owns her songs and every hologram that sings them. She has not performed as herself in years.'), say('saki', 'A thousand of me, and none of them mine.')],
    rival: [say('saki', 'Which one of me will you catch?'), say('zara', 'The one that throws the disc.')],
    ending: [cap('One by one the holograms bow and fade. The spotlight finds the only one left.'), say('saki', 'Hello. I am the real one.')],
  },
  zara: {
    intro: [cap('SIBERIA. She is the only one who ever took a set off Jett Riot. He had it erased.'), say('zara', 'You can delete the score. You cannot delete me.')],
    rival: [say('zara', 'Your tricks need someone to fall for them.'), say('saki', 'And walls need somewhere to stand.')],
    ending: [cap('His board is still here. It just will not be going anywhere until spring.'), say('zara', 'Put that in the record book.')],
    endingLow: true,
  },
  jett: {
    intro: [cap('VENICE BEACH. Ten years undefeated, and now every one of them wants a piece of him. Fine. He is taking the tour to them.'), say('jett', 'Seven courts. Seven chumps. Then the one who got away.')],
    rival: [say('nova', 'Nice board. Those thrusters look awfully familiar.'), say('jett', 'Finders keepers, moon girl.')],
    ending: [cap('The ice cracks, the crowd goes wild, and this time there is nothing for anyone to erase.'), say('jett', 'Undefeated. Say it with me.')],
    reveal: [
      [cap('SIBERIA. One set, ten years ago. He deleted it from every record in the world except hers.')],
      [say('zara', 'You came all this way to lose to me again?'), say('jett', 'Lose? Check the books, sweetheart.')],
    ],
  },
};

/** Two panels, one per beat of the boss's entrance. */
export const BOSS_REVEAL: Line[][] = [
  [cap('Ten years. Nobody has beaten the man they named it after.')],
  [say(JETT.id, 'Beat me and take anything I own. Nobody ever leaves with anything.'), say(JETT.id, 'Gravity is for losers, friend.')],
];
