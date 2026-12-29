# frozen_string_literal: true

require "securerandom"

class InspectionTicket < ApplicationRecord
  PRIORITIES = %w[low medium high critical].freeze
  STATUSES = %w[open in_progress completed].freeze

  belongs_to :site

  before_validation :assign_defaults, on: :create

  validates :ticket_no, presence: true, uniqueness: true
  validates :equipment_name, presence: true
  validates :inspector_name, presence: true
  validates :priority, inclusion: { in: PRIORITIES }
  validates :status, inclusion: { in: STATUSES }
  validates :temperature_c, numericality: { greater_than_or_equal_to: -50.0, less_than_or_equal_to: 200.0 }
  validates :inspected_at, presence: true

  private

  def assign_defaults
    self.ticket_no = "FO-LIVE-#{SecureRandom.hex(4).upcase}" if ticket_no.blank?
    self.priority = "medium" if priority.blank?
    self.status = "open" if status.blank?
    self.temperature_c = 36.5 if temperature_c.nil?
    self.inspected_at ||= Time.current.utc.change(usec: 0)
  end
end
