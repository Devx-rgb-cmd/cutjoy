# Cutjoy

**Just talk. The editing is done for you.** Drop in a video of yourself talking and get a finished Short back: pauses and ums cut, made vertical, captions added, sound evened out.

### [Open Cutjoy](https://devx-rgb-cmd.github.io/cutjoy/)

Free, no account, no watermark. Your video never leaves your computer.

[![The words of a recording, with an "umm", an "uhh" and a repeated line being crossed out. Beside them, Cutjoy turns the 18 second recording into a 7 second vertical video with captions](docs/demo.gif)](https://devx-rgb-cmd.github.io/cutjoy/)

*Cutjoy itself, with the waiting sped up. The coffee clip and its voice were made on a computer.*

## What it does

You drop in one video, or press **Try it with an example** to see it work first. There is nothing to set up. Cutjoy then:

- cuts the pauses, the ums, and the first go at a sentence you started twice
- turns a wide video into a tall one, and looks for where you are in the picture
- writes captions that light up word by word
- brings your voice to a normal, steady loudness
- adds a small zoom at some cuts, so they look meant
- suggests a caption and hashtags from what you said
- can put a soft or upbeat tune under your voice, written for Cutjoy, so there is no copyright to worry about

If something is off, click a word to fix its spelling, cut it or bring it back. You can also change how much it cuts, the caption style and the framing, then update the video.

## The full editor

[Open the editor](https://devx-rgb-cmd.github.io/cutjoy/editor.html) when you want to do it yourself, or press **Keep editing in the full editor** after the automatic cut.

[![The Cutjoy editor: a talking video in the middle, a yellow title on it, and a timeline with text, video, music and a sound effect](docs/editor.png)](https://devx-rgb-cmd.github.io/cutjoy/editor.html)

- **Edit by reading.** Cutjoy writes down what you say. Pick words and cut them, and they leave the video.
- **A timeline** with your video, pictures and clips on top, text and sound. Drag, trim, split, copy, undo.
- **Text and captions** with fonts, colours, boxes, emoji and ways to come in. Captions light up word by word.
- **Seven transitions**, filters, brightness, contrast, colour and warmth, slow zooms, round or circle clips. Crop any side of a video or picture.
- **Sound:** record your voice, two tunes and eight sound effects made for Cutjoy, fades, and music that goes quiet under talking. Speed changes keep your voice at its normal pitch.
- **Four shapes:** tall, wide, square and portrait. Export from 720p to 4K, at 24, 30 or 60 pictures a second.
- **Projects save themselves** in your browser. Clearing the browser's data removes them, so export what you want to keep.

Keys: Space plays, S splits, Delete removes, Ctrl+Z undoes, Ctrl+D copies, the arrows step one picture.
## Posting

**Share to an app** hands the video to TikTok, YouTube or another app you have installed, where your device supports it. **Post on TikTok** and **Post on YouTube** save the video, copy your caption and open the upload page.

You press the last button yourself. YouTube and TikTok keep videos private when they come from an app they haven't reviewed, so a new tool can't post publicly for you. Tools that get around that by pretending to be you can put your account at risk.

## Is it really private?

The page is a set of plain files with no server behind it. A [rule at the top of the page](index.html) makes your browser block connections to any other site, and the tests check that it does. The speech reader runs on your computer too. Once you've used it, it works with the internet off.

## What to know

- **Watch the video before you post it.** It can mishear a word or cut something you wanted.
- English only for now.
- It's made for one person talking to a camera. The automatic page doesn't pick highlights out of a long video, or add other clips. The editor can add clips.
- The first video downloads about 90 MB for the speech reader. After that it's kept in your browser.
- Speed depends on your computer. A 29 second test clip took 25 to 29 seconds on a laptop with no graphics help.
- Works in Chrome and Edge. On Linux the sound is saved as Opus, which some apps don't accept. Videos can be up to 20 minutes.

## Tests

`npm test` needs Node 22 or newer, and Chrome or Edge. It gives the real page a recording with known words, ums and pauses, then watches and listens to the finished video. It checks that every real word is still there, that the ums are gone, and that picture and sound still line up. It does the same in the editor, with a mouse and a keyboard.

`npm start` runs Cutjoy on your own computer. There is no build step.

## Credits

Video reading and writing by [Mediabunny](https://github.com/Vanilagy/mediabunny). Speech reading by [Whisper](https://github.com/openai/whisper) through [Transformers.js](https://github.com/huggingface/transformers.js). See [THIRD-PARTY.md](THIRD-PARTY.md). Cutjoy is under the [MIT license](LICENSE).
