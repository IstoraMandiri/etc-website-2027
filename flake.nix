{
  description = "The development environment of the Ethereum Classic website, Node 22 and pnpm";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs =
    { nixpkgs, ... }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
    in
    {
      # `nix develop` opens a shell with these, and
      # `nix develop -c pnpm dev` starts the dev server.
      devShells = nixpkgs.lib.genAttrs systems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
        in
        {
          default = pkgs.mkShellNoCC {
            packages = [
              # The Node line in .nvmrc and the pnpm line in package.json.
              pkgs.nodejs_22
              pkgs.pnpm_12
            ];
          };
        }
      );
    };
}
