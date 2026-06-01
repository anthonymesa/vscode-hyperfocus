{
  description = "HyperFocus Tracker - VS Code Extension Development Environment";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, flake-utils }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = import nixpkgs { inherit system; };
      in
      {
        devShells.default = pkgs.mkShell {
          buildInputs = with pkgs; [
            # Runtime & package management
            nodejs_22

            # VS Code extension tooling
            vsce

            # Build tools
            typescript
            typescript-language-server
            esbuild

            # Utilities
            jq
            git
          ];

          shellHook = ''
            echo "🧠 HyperFocus Tracker dev environment loaded"
            echo "   Node: $(node --version)"
            echo "   npm:  $(npm --version)"
            export PATH="$PWD/node_modules/.bin:$PATH"
          '';
        };
      });
}
