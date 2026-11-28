# frozen_string_literal: true

# Prepares the primary host for the pre-deploy hook's `kamal app exec` (migrate), with Kamal's own commands:
# - creates the `kamal` network when it is missing: Kamal creates it only in proxy:boot, after the hook, so on a fresh
#   host the migrate container failed with "network kamal not found";
# - uploads one role's env file for the version being deployed, as App::Boot#start_new_version does before it starts
#   that role: Kamal 2.7 writes env files only while booting a role, after the hook, so a first deploy failed with no
#   --env-file (docker exit 125) and later ones migrated with the previous version's environment.
# Both found by the P3.S5b rehearsal. Run by .kamal/hooks/pre-deploy inside the pinned Kamal image; it never prints a
# value (the env file is written with mode 0600).
#
#   ruby .kamal/prepare-migrate-host.rb <role>
require "kamal"
include SSHKit::DSL

role_name = ARGV.fetch(0) { abort "usage: ruby .kamal/prepare-migrate-host.rb <role>" }

KAMAL.configure(
  config_file: Pathname.new(File.expand_path("config/deploy.yml")),
  destination: ENV["KAMAL_DESTINATION"].to_s.empty? ? nil : ENV["KAMAL_DESTINATION"],
  version: ENV.fetch("KAMAL_VERSION")
)

role = KAMAL.config.role(role_name) or abort "no role #{role_name} in config/deploy.yml"
host = role.primary_host

on([host]) do
  execute(*KAMAL.docker.create_network) unless test(:docker, :network, :inspect, :kamal)
  execute(*KAMAL.app(role: role, host: host).ensure_env_directory)
  upload!(role.secrets_io(host), role.secrets_path, mode: "0600")
end
