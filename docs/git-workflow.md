# Git workflow

## Open a pull request

1. Fork this repository on GitHub and clone your fork using the URL GitHub gives you.
2. In your clone, sync the default branch with upstream, then create a topic branch with a short, descriptive name such as `fix/usage-refresh`.
3. Make the change and run the [local checks](../CONTRIBUTING.md#working-on-a-change).
4. Review the change and stage only the files that belong in the pull request.

```sh
git status --short
git diff
git add -p
git diff --cached
```

Add new files by path. Use a commit subject that describes the change, then push the branch to your fork and open a pull request against this repository's default branch. Explain what changed and how you verified it. Add screenshots for visible changes when useful, with personal usage data removed.

## Files to commit

Commit source, configuration, documentation, and `package-lock.json` when dependencies change. Keep generated native workspaces, build outputs, local editor state, keystores, and exports out of Git. The [ignore rules](../.gitignore) list repository defaults. Git can still track a file that was committed before it was added to those rules.

Metron needs its checked-in native module under `modules/`. The ignored root `android/` directory is generated from that module and the Expo app configuration.

## Before publishing

Review the files, commit messages, and author and committer addresses in the branches and tags you intend to publish. GitHub exposes that metadata with the commits. To inspect the addresses in local history, use the following command.

```sh
git log --all --format='%an <%ae>%n%cn <%ce>' | sort -u
```

To keep your address private on future commits, configure Git to use the no-reply address from your GitHub email settings. The change applies to new commits. [GitHub commit email instructions](https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-personal-account-on-github/managing-email-preferences/setting-your-commit-email-address)

On GitHub, enable private vulnerability reporting so the [security policy](../SECURITY.md) has a working reporting channel. Confirm that the checks run on the default branch before publishing a release.
