# frozen_string_literal: true

Rails.application.routes.draw do
  root "inspections#index"

  resources :inspections, only: %i[index show new create update]

  get "up" => "rails/health#show", as: :rails_health_check
end
