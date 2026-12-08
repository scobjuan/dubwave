# Languages

| Pair               | Translation                                                | Voice         |
| ------------------ | ---------------------------------------------------------- | ------------- |
| English to Spanish | Browser translator when available, otherwise a local model | System voices |
| Spanish to English | Browser translator when available, otherwise a local model | System voices |

The extension interface is available in English and Spanish and follows the browser
language. More language pairs are planned after 0.1.0.

The language of the subtitles is the one the subtitle track declares. When a track declares
none (or a code such as `und`), Dubwave detects it on the device with the browser's built-in
language detector, from at least five lines of the track; it reads more lines when the first
answer is unsure.
