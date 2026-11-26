# Running MeowAssist at home (Mac mini + Ollama + free ngrok tunnel)

This is the whole setup behind the optional AI feature (issue #20). Cost: $0.
The model never leaves the house; the only public piece is a throwaway tunnel URL.

## 1. Mac mini (one time)

    brew install ollama ngrok                                   # or the pkgs from ollama.com / ngrok.com
    ollama pull gemma4:e4b

Check it listens for the LAN/dev machine:

    OLLAMA_HOST=0.0.0.0 ollama serve        # then: curl http://<mac-mini>:11434/api/tags

## 2. Free tunnel WITH a shared secret (the free URL is guessable, so guard it)

    ngrok http 11434 --basic-auth "meowlog:SOME_LONG_RANDOM_SECRET"

It prints a URL like `https://random-words-joined-together.ngrok-free.dev`.
The free plan gives each account a stable hostname, so the URL survives restarts
(unlike Cloudflare quick tunnels, which we hit first: free quick tunnels were
rate-limited with "status 429: Tunnelstore request failed" before we could use
one). The Basic auth pair still guards it: without it any passer-by could burn
GPU time on the Mac mini.

## 3. Point MeowLog at it

Local (XAMPP): put the tunnel URL in `api/config.local.php`:

    'assist_url'   => 'https://your-tunnel-name.ngrok-free.dev',
    'assist_model' => 'gemma4:e4b',
    'assist_key'   => 'meowlog:SOME_LONG_RANDOM_SECRET',   // sent as Basic auth

Live (nuwebspace): same three lines in `api/config.php` (the gitignored one on the
server, edited through WinSCP). Empty assist_url = feature off, controls hidden.

## 4. Why this shape

- sign-in + CSRF + 10 calls per 15 minutes per account are enforced before anything
  leaves the server (tools/smoke-api.php section 8f proves it against a fake Ollama);
- the system prompt is fixed and the draft is wrapped in <data> tags (prompt-injection
  stance); the answer renders as plain text;
- summarise selects the newest 20 visible posts server-side - the browser cannot
  push arbitrary text into the prompt;
- with no URL configured every assist answer is a friendly 503 AND the UI hides the
  buttons entirely (the session answer carries assistAvailable), so the live site
  without the tunnel shows nothing broken;
- gemma4:e4b is a reasoning model: assist.php sends think:false, otherwise Ollama
  spends the whole num_predict budget on hidden thinking and the visible answer
  comes back empty (found on the first real live call).

## 4b. The corner help desk (Coco)

Signed-in users see a floating calico-cat button in the bottom-right corner of
every page (components/AssistDock.jsx). It opens a small help chat: one question
at a time, answered by the same assist endpoint in mode "help". The prompt is a
fixed fact sheet about this app and the question only travels as <data>, so the
chat answers about MeowLog and refuses everything else - the fact sheet IS the
scope boundary. The button only appears when the deployment actually has a model
configured, so nothing broken shows without the tunnel. Coco is drawn with the
same palette custom properties as the brand mark, so she flips with dark mode.

## 5. Demo checklist (Part 2 video)

1. Mac mini: `ollama serve` + `ngrok http 11434 --basic-auth ...` (URL is stable
   on the free plan, so normally no config edit is needed)
2. if the URL ever changes: update assist_url in config, wait ~10 s
3. timeline -> Summarise button appears -> one-line digest
4. composer -> type a long draft -> Shorten with MeowAssist -> text replaced
5. say the honest caveat: local model, zero API cost, occasional weak answers,
   rate-limited, and live only works while the tunnel process is running.
