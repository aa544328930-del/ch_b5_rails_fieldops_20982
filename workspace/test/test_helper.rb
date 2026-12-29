# frozen_string_literal: true

ENV["RAILS_ENV"] ||= "test"
require_relative "../config/environment"
require "rails/test_help"
require Rails.root.join("lib/fieldops_seeder").to_s

if ActiveRecord::Base.connection.data_source_exists?("sites") &&
   (Site.count < 6 || InspectionTicket.count < 30)
  FieldopsSeeder.seed!(force: true)
end

module ActiveSupport
  class TestCase
    fixtures :all
  end
end
