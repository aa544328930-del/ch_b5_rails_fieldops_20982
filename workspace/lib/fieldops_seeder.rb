# frozen_string_literal: true

# Deterministic synthetic sites & inspection tickets for FieldOps Portal (#20982 / #11969).
module FieldopsSeeder
  SITES = [
    { code: "SITE-N01", name: "北区变电站一号站", region: "north", address: "虚构工业大道 101 号" },
    { code: "SITE-N02", name: "北区冷链枢纽站", region: "north", address: "虚构物流港路 208 号" },
    { code: "SITE-E01", name: "东区风力升压站", region: "east", address: "虚构海风路 15 号" },
    { code: "SITE-E02", name: "东区智慧水泵站", region: "east", address: "虚构河滨大道 88 号" },
    { code: "SITE-S01", name: "南区光伏储能站", region: "south", address: "虚构阳光园路 66 号" },
    { code: "SITE-W01", name: "西区燃气压气站", region: "west", address: "虚构西环路 312 号" }
  ].freeze

  EQUIPMENTS = [
    "主变压器 A 相",
    "高压开关柜 #02",
    "变频循环水泵",
    "储能逆变模块",
    "冷却塔风机组",
    "气体泄漏传感柜"
  ].freeze

  INSPECTORS = %w[张工 李敏 王磊 赵雪 陈航 周宁].freeze
  PRIORITIES = %w[low medium high critical].freeze
  STATUSES = %w[open in_progress completed].freeze

  module_function

  def seed!(force: false)
    return if !force && Site.count >= 6 && InspectionTicket.count >= 30

    ActiveRecord::Base.transaction do
      if force
        InspectionTicket.delete_all
        Site.delete_all
      end

      sites = SITES.map do |attrs|
        Site.find_or_create_by!(code: attrs[:code]) do |s|
          s.name = attrs[:name]
          s.region = attrs[:region]
          s.address = attrs[:address]
        end
      end

      return if InspectionTicket.count >= 30

      base_time = Time.utc(2026, 12, 28, 8, 0, 0)
      (1..30).each do |idx|
        ticket_no = format("FO-2026-%04d", idx)
        InspectionTicket.find_or_create_by!(ticket_no: ticket_no) do |t|
          t.site = sites[(idx - 1) % sites.size]
          t.equipment_name = "#{EQUIPMENTS[(idx - 1) % EQUIPMENTS.size]} (#{format('%02d', idx)})"
          t.inspector_name = INSPECTORS[(idx - 1) % INSPECTORS.size]
          t.priority = PRIORITIES[(idx - 1) % PRIORITIES.size]
          t.status = STATUSES[(idx - 1) % STATUSES.size]
          t.temperature_c = (32.0 + ((idx * 17) % 38)).round(1)
          t.notes = "例行设备温度与接线端子巡检记录 ##{idx}，状态参数已核对。"
          t.inspected_at = base_time + idx.hours
        end
      end
    end
  end
end
