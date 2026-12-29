# frozen_string_literal: true

class Site < ApplicationRecord
  REGIONS = %w[north east south west].freeze

  has_many :inspection_tickets, dependent: :restrict_with_exception

  validates :code, presence: true, uniqueness: true
  validates :name, presence: true
  validates :region, inclusion: { in: REGIONS }
  validates :address, presence: true
end
