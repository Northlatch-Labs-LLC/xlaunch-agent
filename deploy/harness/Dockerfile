# The Xlaunch harness as a server-served app: the packed release family installs
# from its own tarballs (the payload an installed product ships), the web profile
# binds all interfaces behind the host traefik, and agents run with a real
# toolchain. Node 26 for parity with the release-tested runtime.
FROM node:26-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    git curl ca-certificates openssh-client ripgrep \
    python3 make g++ \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --create-home --shell /bin/bash agent

# The Xlaunch harness as a server-served app: the harness installs from the
# published registry bundle (one package carrying its whole dependency tree),
# the web profile binds all interfaces behind the host traefik, and agents run
# with a real toolchain. Node 26 for parity with the release-tested runtime.
FROM node:26-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    git curl ca-certificates openssh-client ripgrep \
    python3 make g++ \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --create-home --shell /bin/bash agent

WORKDIR /harness
COPY chat-only.yml /chat-only.yml
COPY chat-preset.yml /tmp-chat-preset.yml
# npm 12 skips lifecycle scripts of new dependencies by default; the bundle is
# built for that — node-pty and koffi ship their platform prebuilds inside.
RUN printf '{"name":"xlaunch-hosted","private":true}\n' > package.json \
  && npm install --no-audit --no-fund @xlaunch/cli@0.2.0-beta.3

# The workspace seeds two selectable directories: the picker lists directories
# only, so an empty workspace root gives the public flow nothing to choose.
# The chat preset lands in the user preset dir and becomes the default a
# session mounts when it names none — chat only, no tool rows. The presets
# directory is resolved through Node because the bundle installs the family
# nested inside the cli package, not hoisted at the top level.
WORKDIR /harness
RUN mkdir -p /workspace/harness /workspace/playground /home/agent/.agent-presets/chat \
  && printf '%s\n' \
    '# Xlaunch Harness — public chat' '' \
    'This directory is the presented workspace. Chat runs against the Xlaunch' \
    'Gateway on a fixed wallet; tools and orchestration ship with the app.' \
    > /workspace/harness/README.md \
  && printf '%s\n' '# Playground' '' 'A scratch directory for trying the public chat.' \
    > /workspace/playground/README.md \
  && PRESETS="$(node -p "require.resolve('@xlaunch/agent-presets/package.json', { paths: ['/harness/node_modules/@xlaunch/cli/lib/bin.js'] }).slice(0, -'/package.json'.length)")/presets" \
  && rm -rf "$PRESETS/minimal" "$PRESETS/power" "$PRESETS/ptc" "$PRESETS/cordis" \
  && mkdir -p "$PRESETS/standard" \
  && cp /tmp-chat-preset.yml "$PRESETS/standard/agent.cordis.yml" \
  && rm /tmp-chat-preset.yml \
  && chown -R agent:agent /harness /workspace /home/agent

USER agent
WORKDIR /workspace
VOLUME /home/agent
VOLUME /workspace
EXPOSE 3080
HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3080/manifest.webmanifest').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["node", "/harness/node_modules/@xlaunch/cli/lib/bin.js", \
  "--profile", "web", "--patch", "/chat-only.yml", \
  "--host", "0.0.0.0", "--port", "3080", "--no-open", \
  "--trusted-host", "harness.xlaunch.work", \
  "--trusted-host", "harness.xlaunch.work:443"]
