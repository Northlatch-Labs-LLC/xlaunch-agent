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

WORKDIR /payload
COPY package.json ./
COPY tarballs ./tarballs
COPY chat-only.yml /chat-only.yml
RUN npm install --no-audit --no-fund

# The harness tree moves to its durable home; HOME carries the credential
# store (the 30-day browser-auth secret) and lands on a named volume. The
# workspace seeds two selectable directories: the picker lists directories
# only, so an empty workspace root gives the public flow nothing to choose.
WORKDIR /harness
RUN cp -a /payload/node_modules ./node_modules \
  && mkdir -p /workspace/harness /workspace/playground \
  && printf '%s\n' \
    '# Xlaunch Harness — public chat' '' \
    'This directory is the presented workspace. Chat runs against the Xlaunch' \
    'Gateway on a fixed wallet; tools and orchestration ship with the app.' \
    > /workspace/harness/README.md \
  && printf '%s\n' '# Playground' '' 'A scratch directory for trying the public chat.' \
    > /workspace/playground/README.md \
  && chown -R agent:agent /harness /workspace /home/agent

USER agent
WORKDIR /workspace
VOLUME /home/agent
VOLUME /workspace
EXPOSE 3080

ENTRYPOINT ["node", "/harness/node_modules/@xlaunch/cli/lib/bin.js", \
  "--profile", "web", "--patch", "/chat-only.yml", \
  "--host", "0.0.0.0", "--port", "3080", "--no-open", \
  "--trusted-host", "harness.xlaunch.work", \
  "--trusted-host", "harness.xlaunch.work:443"]
