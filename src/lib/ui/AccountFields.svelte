<script lang="ts">
	let { username = '', displayName = '' }: { username?: string; displayName?: string } = $props();
</script>

<div class="field">
	<label for="username">Username</label>
	<input class="input" id="username" name="username" autocomplete="username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9][A-Za-z0-9._\-]+" value={username ?? ''} />
	<span class="hint">3–32 letters, digits, dots, dashes or underscores.</span>
</div>
<div class="field">
	<label for="display_name">Display name <span class="muted">(optional)</span></label>
	<input class="input" id="display_name" name="display_name" maxlength="60" value={displayName ?? ''} />
	<span class="hint">Shown to other committee members. Leave empty to show your username.</span>
</div>
<div class="field">
	<label for="password">Password</label>
	<input class="input" id="password" name="password" type="password" autocomplete="new-password" required minlength="10" />
	<span class="hint">At least 10 characters.</span>
</div>
<div class="field">
	<label for="password2">Repeat password</label>
	<input class="input" id="password2" name="password2" type="password" autocomplete="new-password" required minlength="10" />
</div>
