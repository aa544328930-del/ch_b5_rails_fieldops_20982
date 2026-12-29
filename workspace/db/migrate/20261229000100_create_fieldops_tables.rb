# frozen_string_literal: true

class CreateFieldopsTables < ActiveRecord::Migration[7.2]
  def change
    create_table :sites do |t|
      t.string :code, null: false
      t.string :name, null: false
      t.string :region, null: false
      t.string :address, null: false
      t.timestamps
    end
    add_index :sites, :code, unique: true

    create_table :inspection_tickets do |t|
      t.string :ticket_no, null: false
      t.integer :site_id, null: false
      t.string :equipment_name, null: false
      t.string :inspector_name, null: false
      t.string :priority, null: false, default: "medium"
      t.string :status, null: false, default: "open"
      t.float :temperature_c, null: false, default: 36.5
      t.text :notes
      t.datetime :inspected_at, null: false
      t.timestamps
    end
    add_index :inspection_tickets, :ticket_no, unique: true
    add_index :inspection_tickets, :site_id
    add_index :inspection_tickets, %i[priority status]
  end
end
