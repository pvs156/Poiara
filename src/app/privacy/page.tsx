/** What Poiara keeps, who else is sent something, how to remove it, and the terms. Every line is what the code does: tests/landing/privacy.test.tsx. */
import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/landing/Logo";
import "./privacy.css";

const ISSUES = "https://github.com/pvs156/Poiara/issues";

export const metadata: Metadata = {
  title: "Privacy and terms: Poiara",
  description: "What Poiara keeps, who else is sent something, how to remove it, and the terms.",
};

export default function PrivacyPage() {
  return (
    <main className="privacy">
      <header>
        <Link href="/" aria-label="Poiara home">
          <Logo hidden />
        </Link>
      </header>
      <h1>Privacy and terms</h1>
      <p className="pv-lead">You can design a robot without an account. Poiara has no ads and doesn’t track you. Some things do leave your browser, and this page says which.</p>
      <p className="pv-date">Last changed on 24 December 2026.</p>

      <section>
        <h2>In your browser</h2>
        <div>
          <p>Your projects and their earlier versions, the last 50 messages of each chat, your parts, your printer and the robots you installed are kept in this browser. So is a message you typed but didn’t send, until you close the tab.</p>
          <p>Signing in uses two cookies. One keeps you signed in for 30 days after you last used Poiara. The other lasts five minutes, while you sign in. There are no other cookies.</p>
        </div>
      </section>

      <section>
        <h2>In Poiara’s database</h2>
        <div>
          <p>The database is at Cloudflare. It holds:</p>
          <ul>
            <li>
              <b>Your account, if you make one.</b> A random number and the public half of your passkey. No name and no password. If you sign in with Google, also Google’s number for you and your email address.
            </li>
            <li>
              <b>A free place or a payment, if Poiara asks for one.</b> That you have a free place and since when, or Stripe’s number for the payment, its amount and its date. Never your card.
            </li>
            <li>
              <b>Your projects, if you sign in.</b> Everything in each one, with the description you typed. Chats are not saved to your account.
            </li>
            <li>
              <b>Robots with voice or speech.</b> The name you gave the robot, a scrambled copy of its key, when it was installed, when it last used voice or speech, and your account if you were signed in.
            </li>
            <li>
              <b>The kit list, if you join it.</b> Your email address and your answers in that form.
            </li>
            <li>
              <b>Your network address, for a short time.</b> It is kept with a count of requests, so that one visitor can’t use up everyone’s share. The longest count runs for a day. Old ones are cleared as the site is used.
            </li>
          </ul>
        </div>
      </section>

      <section>
        <h2>What is sent to others</h2>
        <div>
          <ul>
            <li>
              <b>What you write in the chat.</b> The last few messages and a summary of your robot go through Poiara’s server to OpenRouter, which passes them to a company that runs the AI model. The model is DeepSeek V4.1 Flash. Poiara tells OpenRouter to use only companies that don’t collect what they are sent. Please don’t type anything private. Poiara’s own server doesn’t keep your messages.
            </li>
            <li>
              <b>What you say to a robot with voice.</b> While you hold its button, it records you. Cloudflare turns the recording into words, and the words go to OpenRouter in the same way.
            </li>
            <li>
              <b>What a robot says out loud.</b> The words, with the text of your reminders, go to Cloudflare to be turned into speech. Poiara doesn’t keep the recording, the words or the speech. The robot keeps its spoken reminders.
            </li>
            <li>
              <b>Google, if you sign in with it.</b> Google learns that you use Poiara. Poiara asks Google only who you are and for your email address.
            </li>
            <li>
              <b>Stripe, if you pay.</b> You pay on Stripe’s own page. Stripe gets your card and the email address you use there. Poiara sends it your account’s random number, and your email address if you signed in with Google.
            </li>
            <li>
              <b>Every visit.</b> Cloudflare runs the site, so it sees your network address and the pages you open. When something breaks, Poiara logs what kind of failure it was, without your text or your address.
            </li>
            <li>
              <b>Shop links.</b> They open Amazon or AliExpress with the name of the part. Nothing goes to a shop until you open its link.
            </li>
          </ul>
          <p>Your Wi-Fi password is typed on the robot’s own page and stays on the robot. The network it opens for this has no password, so while you set it up, someone nearby who listens in could read what you type.</p>
        </div>
      </section>

      <section>
        <h2>How to remove it</h2>
        <div>
          <ul>
            <li>
              <b>One project.</b> Open More, then Projects, and delete it. Signed in, that also deletes it from your account.
            </li>
            <li>
              <b>Your account.</b> Open More, then Account, then “Delete my account”. That deletes the account, its passkeys, its link to Google, the projects saved to it, and your place on the kit list if you joined while signed in. Projects in your browser stay, and so does the passkey on your device: remove that one in your device’s password settings.
            </li>
            <li>
              <b>Everything in this browser.</b> Clear this site’s data in your browser’s settings.
            </li>
            <li>
              <b>The kit list, if you joined while signed out.</b> Poiara can’t tell whose address it is, so there is no button for this yet. Open an issue that says you want to leave the kit list, and leave your address out of it. The project’s owner removes entries by hand.
            </li>
            <li>
              <b>A robot’s entry.</b> Deleting your account unlinks the robot, so that its voice keeps working. The entry itself stays, and there is no button to remove it yet.
            </li>
          </ul>
          <p>A free place or a payment stays on the list without your account, so it can’t be used again or by someone else. Stripe keeps its own record of a payment.</p>
          <p>Cloudflare can restore the database to an earlier day, for up to 7 days. Until then, something you deleted can still be in that history.</p>
        </div>
      </section>

      <section>
        <h2>Terms</h2>
        <div>
          <ul>
            <li>
              <b>The designs are experimental.</b> Software makes and checks them, and it can be wrong. Nobody has finished a robot from these designs yet.
            </li>
            <li>
              <b>You build at your own risk.</b> Measure your parts before you print. Check every wire against the guide and your parts’ own labels before you connect power. If something gets hot, smells or smokes, unplug it.
            </li>
            <li>
              <b>Don’t rely on a robot for anything that matters,</b> such as medicine or an alarm.
            </li>
            <li>
              <b>It comes as it is.</b> Poiara is free, with no promise that it works or stays online. The code is open source under the MIT licence.
            </li>
            <li>
              <b>Prices and shop results are the shops’ own.</b> Check that a part matches before you buy it.
            </li>
          </ul>
        </div>
      </section>

      <section>
        <h2>Questions</h2>
        <div>
          <p>
            Ask in <a href={ISSUES}>the project’s issues on GitHub</a>. Anyone can read them, so don’t post private details there, such as your address, email or keys.
          </p>
        </div>
      </section>
    </main>
  );
}
