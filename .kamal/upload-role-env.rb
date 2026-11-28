# frozen_string_literal: true

# Uploads one role's env file for the version being deployed to the primary host, exactly as Kamal's own
# App::Boot#start_new_version does before it starts that role. Kamal 2.7 writes env files only while booting a role,
# which happens after the pre-deploy hook, so on a first deploy the hook's `kamal app exec` (which passes
# --env-file <that file>) failed with docker exit 125 (P3.S5b rehearsal). Run by .kamal/hooks/pre-deploy inside the
# pinned Kamal image; it never prints a value (the file is written with mode 0600).
#
#   ruby .kamal/upload-role-env.rb <role>
require "kamal"
include SSHKit::DSL

role_name = ARGV.fetch(0) { abort "usage: ruby .kamal/upload-role-env.rb <role>" }

KAMAL.configure(
  config_file: Pathname.new(File.expand_path("config/deploy.yml")),
  destination: ENV["KAMAL_DESTINATION"].to_s.empty? ? nil : ENV["KAMAL_DESTINATION"],
  version: ENV.fetch("KAMAL_VERSION")
)

role = KAMAL.config.role(role_name) or abort "no role #{role_name} in config/deploy.yml"
host = role.primary_host

on([host]) do
  execute(*KAMAL.app(role: role, host: host).ensure_env_directory)
  upload!(role.secrets_io(host), role.secrets_path, mode: "0600")
end
