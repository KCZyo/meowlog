# Running MeowAssist at home (Mac mini + Ollama + free Cloudflare quick tunnel)

This is the whole setup behind the optional AI feature (issue #20). Cost: $0.
The model never leaves the house; the only public piece is a throwaway tunnel URL.

## 1. Mac mini (one time)

    brew install ollama cloudflare-cloudflare-cn/tap/cloudflared   # or the pkgs from ollama.com / cloudflare.com
    ollama pull gemma3n:e4b

Check it listens for the LAN/dev machine:

    OLLAMA_HOST=0.0.0.0 ollama serve        # then: curl http://<mac-mini>:11434/api/tags

## 2. Quick tunnel WITH a shared secret (the free URL is guessable, so guard it)

    cloudflared tunnel --url http://localhost:11434 --basic-auth "meowlog:SOME_LONG_RANDOM_SECRET"

It prints a URL like `https://random-words-of-the-day.trycloudflare.com`.
It changes every time cloudflared restarts - that is fine: the URL is one config
line, and the feature is switched off (button hidden) whenever it is empty.

## 3. Point MeowLog at it

Local (XAMPP): put the tunnel URL in `api/config.local.php`:

    'assist_url'   => 'https://random-words-of-the-day.trycloudflare.com',
    'assist_model' => 'gemma3n:e4b',
    'assist_key'   => 'meowlog:SOME_LONG_RANDOM_SECRET',   // sent as Basic auth

Live (nuwebspace): same three lines in `api/config.php` (the gitignored one on the
server, edited through WinSCP). Empty assist_url = feature off, controls hidden.

## 4. Why this shape

- sign-in + CSRF + 5 calls per 15 minutes per account are enforced before anything
  leaves the server (tools/smoke-api.php section 8f proves it against a fake Ollama);
- the system prompt is fixed and the draft is wrapped in <data> tags (prompt-injection
  stance); the answer renders as plain text;
- summarise selects the newest 20 visible posts server-side - the browser cannot
  push arbitrary text into the prompt;
- with no URL configured every assist answer is a friendly 503 AND the UI hides the
  buttons entirely (the session answer carries assistAvailable), so the live site
  without the tunnel shows nothing broken.

## 5. Demo checklist (Part 2 video)

1. Mac mini: `ollama serve` + `cloudflared tunnel ... --basic-auth ...` (copy the URL)
2. update assist_url in config, wait ~10 s
3. timeline -> Summarise button appears -> one-line digest
4. composer -> type a long draft -> Shorten with MeowAssist -> text replaced
5. say the honest caveat: local model, zero API cost, occasional weak answers,
   rate-limited, and live only works while the tunnel process is running.
