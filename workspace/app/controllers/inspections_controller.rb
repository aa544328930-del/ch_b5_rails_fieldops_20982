# frozen_string_literal: true

class InspectionsController < ApplicationController
  PER_PAGE = 10

  def index
    @sites = Site.order(:id)
    @region = params[:region].presence
    @priority = params[:priority].presence
    @status = params[:status].presence
    @q = params[:q].presence

    scope = InspectionTicket.includes(:site).order(id: :desc)
    scope = scope.joins(:site).where(sites: { region: @region }) if @region
    scope = scope.where(priority: @priority) if @priority
    scope = scope.where(status: @status) if @status
    if @q
      like = "%#{ActiveRecord::Base.sanitize_sql_like(@q.strip)}%"
      scope = scope.where(
        "inspection_tickets.ticket_no LIKE :q OR inspection_tickets.equipment_name LIKE :q OR inspection_tickets.inspector_name LIKE :q",
        q: like
      )
    end

    @total_count = scope.count
    @total_pages = [(@total_count.to_f / PER_PAGE).ceil, 1].max
    @page = [[params.fetch(:page, 1).to_i, 1].max, @total_pages].min
    @tickets = scope.offset((@page - 1) * PER_PAGE).limit(PER_PAGE)

    respond_to do |format|
      format.html
      format.json do
        render json: {
          page: @page,
          per_page: PER_PAGE,
          total_count: @total_count,
          total_pages: @total_pages,
          filters: { region: @region, priority: @priority, status: @status, q: @q },
          tickets: @tickets.map { |t| ticket_payload(t) }
        }
      end
    end
  end

  def show
    @ticket = InspectionTicket.includes(:site).find(params[:id])
    respond_to do |format|
      format.html
      format.json { render json: ticket_payload(@ticket) }
    end
  end

  def new
    @sites = Site.order(:id)
    @ticket = InspectionTicket.new(priority: "medium", status: "open", temperature_c: 38.5)
  end

  def create
    @sites = Site.order(:id)
    @ticket = InspectionTicket.new(ticket_params)
    if @ticket.save
      respond_to do |format|
        format.html { redirect_to inspection_path(@ticket), notice: "巡检工单 #{@ticket.ticket_no} 已创建入库" }
        format.json { render json: ticket_payload(@ticket), status: :created }
      end
    else
      respond_to do |format|
        format.html { render :new, status: :unprocessable_entity }
        format.json { render json: { errors: @ticket.errors.full_messages }, status: :unprocessable_entity }
      end
    end
  end

  def update
    @ticket = InspectionTicket.find(params[:id])
    if @ticket.update(ticket_params)
      respond_to do |format|
        format.html { redirect_to inspection_path(@ticket), notice: "工单状态已更新" }
        format.json { render json: ticket_payload(@ticket), status: :ok }
      end
    else
      respond_to do |format|
        format.html { render :show, status: :unprocessable_entity }
        format.json { render json: { errors: @ticket.errors.full_messages }, status: :unprocessable_entity }
      end
    end
  end

  private

  def ticket_params
    source = params[:inspection_ticket].is_a?(ActionController::Parameters) ? params.require(:inspection_ticket) : params
    source.permit(:ticket_no, :site_id, :equipment_name, :inspector_name, :priority, :status, :temperature_c, :notes)
  end

  def ticket_payload(ticket)
    {
      id: ticket.id,
      ticket_no: ticket.ticket_no,
      site_id: ticket.site_id,
      site_name: ticket.site.name,
      region: ticket.site.region,
      equipment_name: ticket.equipment_name,
      inspector_name: ticket.inspector_name,
      priority: ticket.priority,
      status: ticket.status,
      temperature_c: ticket.temperature_c,
      notes: ticket.notes,
      inspected_at: ticket.inspected_at.utc.iso8601
    }
  end
end
