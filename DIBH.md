# Breathing Coach

Open `/` to choose 4DCT or DIBH. The original 4DCT coach opens at `/4dct/`. The separate **DIBH coaching** page at `/dibh/` pairs a patient display with one therapist remote. The RTT selects each cue manually. The patient sees large text and a distinct symbol for each instruction.

## Try a GitHub preview

1. Extract this archive. In **SafaCode/breathe**, use the branch selector to create a branch named `dibh-preview` from `main`.
2. On that branch, choose **Add file → Upload files**. Upload the **contents of the extracted project folder** into the repository root. At the top level, `api`, `dibh`, `src`, `package.json`, and `vercel.json` should be alongside one another. Commit to `dibh-preview`.
3. Open a pull request from `dibh-preview` into `main`. With Vercel's GitHub integration enabled for previews, the pull request has a Vercel deployment check or preview link. Open the **same preview** on both devices. Access to a protected preview follows the project's Vercel settings.
4. Use the preview for the clinic's end-to-end rehearsal. Merging into a Vercel production branch can trigger a live deployment.

## Pair and coach

1. On the iPad, choose **DIBH coaching → Patient display**. A QR code and a ten-character code appear for 15 minutes.
2. Scan the QR with the phone camera and choose **Pair with display**. For manual entry on a phone or console browser, open the same site's **DIBH coaching → Therapist remote** and type the code. Compare the display code on both screens.
3. Wait for the remote to acknowledge **Breathe normally**. Tap **Breathe in** to start coaching or **Breathe normally** to release the patient. The release button remains available while another cue awaits acknowledgement.
4. After **Breathe in**, drag the ball up or down. Both screens show its position relative to the target. The patient sees **Too little**, **Just right**, or **Too much**. After the iPad acknowledges an in-zone position and the therapist keeps the ball in the zone for one second, the app switches to **Hold**. During **Hold**, the therapist can keep adjusting the ball. The main cue switches to **Too little** or **Too much** outside the target and returns to **Hold your breath** inside it. **Breathe normally** clears the feedback.
5. The remote identifies the last cue the iPad acknowledged after a visible render opportunity. A pending cue remains labeled as pending. The acknowledgement provides no measurement of respiration, positioning, or beam status.
6. Choose **End session** when finished. An interrupted session needs a fresh pairing code. The patient display returns to **Breathe normally** when its running browser detects interruption. A tab reload on an active display also opens on that instruction.

## Rehearse in the room

First do a staff rehearsal with the beam off. Check the display from the patient’s treatment position, including the couch and gantry positions used for the procedure. Agree on wording, a patient-initiated stop signal, and a backup communication method in the patient's preferred language. Explain that she can breathe whenever she needs to.

Have one RTT operate the remote at the console while another observes the iPad in the room. Check all three cues, including immediate release while a hold is still pending. During a rehearsal hold, lock the phone or disconnect its network. Check the iPad's neutral cue and the remote's loss of confirmation. Re-pair and check that the first instruction is **Breathe normally**.

A frozen or powered-off display cannot be relied upon to update its pixels. A cue can also change independently of beam status. Use the clinic's established breath-hold monitoring, beam interruption, and communication procedures throughout. This software has no interface to imaging or treatment delivery.

## Local rehearsal

Use Node.js 20 or newer. From the extracted project folder, run the following commands.

```sh
npm ci
npm run dev
```

Open the **Network** address printed by Vite on both devices on the same reachable network. Open the address on the iPad before generating its QR code. A code generated on a `localhost` page points the phone at its own loopback address. Local rehearsal uses one Vite process as the pairing relay. The dev server is intended for a trusted test network. Use HTTPS for a hosted deployment.

To test and run the production build locally, use the following commands.

```sh
npm test
npm run build
npm run preview
```

## How the two screens communicate

Both devices send same-origin HTTPS requests to `/api/dibh` on Vercel. The function uses Vercel Runtime Cache in one region (`sfo1`) for ephemeral pairing records and the latest message from each device. A separate database account, API key, and direct phone-to-iPad network connection are unnecessary. A static-file-only host needs an implementation of the relay. Vercel function and cache usage count against the hosting project's quotas.

The cache is a best-effort transport. Each browser tracks message order and requires its peer to echo a recent random challenge. A cached or duplicated packet cannot extend its own validity. The nominal polling interval is 250 ms. Actual response time depends on the network, server, browser, and screen. A responsive browser ends the session if it loses fresh round-trip confirmation for four seconds. An unacknowledged new cue also times out. Neither browser can guarantee an update while its OS or rendering process is suspended.

Session credentials are held in memory. Pairing invitations expire after 15 minutes and grants last at most one hour. The relay accepts the fixed coaching cues and technical connection fields. There is no patient-name or ID field and the app keeps no cue history. The hosting provider may retain routine request metadata.

## Verification

The build type-checks both TypeScript configurations. The automated relay tests cover competing pairing requests, idempotent retries, expired codes, rejected credentials, and separation between rooms. Local WebKit and Chromium browser sessions were used to exercise the production build with the local relay. Checks included QR decoding, an early release while a hold was pending, delayed or replayed messages, loss of connectivity and reloading the display during a hold. Verify the Vercel preview on the physical devices and clinic network.

[Vercel GitHub integration](https://vercel.com/docs/git/vercel-for-github) · [Vercel Runtime Cache](https://vercel.com/docs/runtime-cache)
