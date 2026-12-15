<script lang="ts">
	import { resolve } from '$app/paths';
	let { data } = $props();
</script>

<svelte:head><title>Privacy · Timeline planner</title></svelte:head>

<article class="content privacy">
	<h1>Privacy notice</h1>
	<p class="sub">This tool helps the organising committee plan the conference. It is built to hold as little personal data as possible.</p>

	<h2>What we store</h2>
	<ul>
		<li><b>Your account:</b> a username (a pseudonym is fine), a password hash (argon2id; we can't read your password), an optional display name, the committee roles you pick, your access level (read-only, editor or admin), your display preferences, and, if you requested access, the note you sent with the request.</li>
		<li><b>Your edits:</b> the change log records which account changed what in the plan, and when.</li>
		<li><b>Calendar feeds you create:</b> a name, a filter and a hash of the secret link.</li>
		<li><b>One cookie:</b> a session cookie that keeps you signed in (HttpOnly, Secure, SameSite=Lax). No analytics, tracking, or third-party cookies.</li>
	</ul>
	<p>We don't ask for an email address or your real name. We don't store IP addresses. To slow down password guessing, they are kept in memory only: for about 20 minutes after a sign-in attempt, and about an hour after an access request or the use of an invite link. Tasks are assigned to committee roles, not to people.</p>

	<h2>Why</h2>
	<p>To organise the conference: share the timeline, track who changed what, and undo mistakes (GDPR Art. 6(1)(f), the committee's legitimate interest in organising the event, and Art. 6(1)(b) for running your account).</p>

	<h2>Where</h2>
	<p>On a server run by Uberspace in Germany (EU). Nothing is sent to other services; fonts and scripts are served from this server.</p>

	<h2>How long</h2>
	<ul>
		<li>Sessions expire after 30 days without use.</li>
		<li>Access requests that aren't approved within 30 days are deleted.</li>
		<li>After the conference, an admin can purge the change log and snapshots from before a chosen date (the purge itself is logged: who, when, how much).</li>
		<li>When you delete your account, it is removed at once, and your past edits show as "deleted user".</li>
	</ul>

	<h2>Your rights</h2>
	<p>From your <a href={resolve('/account')}>account page</a> you can download your data as JSON, change your password and delete your account. For anything else (correction, objection, questions), contact:</p>
	<p class="contact">{data.contact || 'The plan admins (contact details not yet set).'}</p>
	<p class="muted">You can also complain to a data protection supervisory authority.</p>
</article>

<style>
	.privacy {
		max-width: 720px;
		margin: 0 auto;
		line-height: 1.6;
	}
	.privacy li {
		margin-bottom: 6px;
	}
	.contact {
		white-space: pre-line;
		background: var(--surface);
		border-radius: 6px;
		padding: 10px 12px;
	}
</style>
