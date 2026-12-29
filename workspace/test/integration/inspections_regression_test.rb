# frozen_string_literal: true

require "json"
require "test_helper"

class InspectionsRegressionTest < ActionDispatch::IntegrationTest
  self.use_transactional_tests = false

  setup do
    InspectionTicket.where("ticket_no LIKE 'FO-REG-%'").delete_all
  end

  teardown do
    InspectionTicket.where("ticket_no LIKE 'FO-REG-%'").delete_all
  end

  test "index show new and json filtering pagination work cleanly" do
    get root_path
    assert_response :success
    assert_includes response.body, "FieldOps Portal"
    assert_includes response.body, "inspections_list"

    get inspections_path(format: :json), params: { priority: "high", page: 1 }
    assert_response :success
    data = JSON.parse(response.body)
    assert_operator data.fetch("total_count"), :>, 0
    assert data.fetch("tickets").all? { |t| t["priority"] == "high" }

    get new_inspection_path
    assert_response :success
    assert_includes response.body, "提交巡检工单"

    site = Site.order(:id).first
    assert_difference("InspectionTicket.count", 1) do
      post inspections_path, params: {
        inspection_ticket: {
          ticket_no: "FO-REG-001",
          site_id: site.id,
          equipment_name: "回归测试变压器",
          inspector_name: "陈工",
          priority: "high",
          status: "open",
          temperature_c: 42.5,
          notes: "回归入库验证"
        }
      }
    end
    ticket = InspectionTicket.find_by!(ticket_no: "FO-REG-001")
    assert_redirected_to inspection_path(ticket)

    get inspection_path(ticket)
    assert_response :success
    assert_includes response.body, "FO-REG-001"
  end

  test "serves application css and fieldops js via propshaft" do
    get root_path
    assert_response :success
    css_match = response.body.match(%r{href="(/assets/application-[^"]+\.css)"})
    js_match = response.body.match(%r{src="(/assets/fieldops-[^"]+\.js)"})
    assert css_match, "Expected Propshaft application.css link in HTML"
    assert js_match, "Expected Propshaft fieldops.js script in HTML"

    get css_match[1]
    assert_response :success
    get js_match[1]
    assert_response :success
  end
end
