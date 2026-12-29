# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[7.2].define(version: 2026_12_29_000100) do
  create_table "inspection_tickets", force: :cascade do |t|
    t.string "ticket_no", null: false
    t.integer "site_id", null: false
    t.string "equipment_name", null: false
    t.string "inspector_name", null: false
    t.string "priority", default: "medium", null: false
    t.string "status", default: "open", null: false
    t.float "temperature_c", default: 36.5, null: false
    t.text "notes"
    t.datetime "inspected_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["priority", "status"], name: "index_inspection_tickets_on_priority_and_status"
    t.index ["site_id"], name: "index_inspection_tickets_on_site_id"
    t.index ["ticket_no"], name: "index_inspection_tickets_on_ticket_no", unique: true
  end

  create_table "sites", force: :cascade do |t|
    t.string "code", null: false
    t.string "name", null: false
    t.string "region", null: false
    t.string "address", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["code"], name: "index_sites_on_code", unique: true
  end
end
