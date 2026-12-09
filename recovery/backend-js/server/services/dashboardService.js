var require_dashboardService = __commonJS({
  "../server/dist/services/dashboardService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.dashboardService = void 0;
    var customerService_1 = require_customerService();
    var queueService_1 = require_queueService();
    var membershipService_1 = require_membershipService();
    var loyaltyService_1 = require_loyaltyService();
    var referralService_1 = require_referralService();
    var notificationService_1 = require_notificationService();
    var eventService_1 = require_eventService();
    var newSongService_1 = require_newSongService();
    var suggestionService_1 = require_suggestionService();
    exports2.dashboardService = {
      async getDashboard(customerId, venueId, tenantId, webOrigin) {
        const [customer, currentRequests, favoriteSongs, performanceStats, membership, loyalty, referrals, unreadNotificationCount, recentNotifications, upcomingEvents, newSongs, mySuggestions] = await Promise.all([
          customerService_1.customerService.getDTO(customerId),
          queueService_1.queueService.getCurrentRequestsForCustomer(venueId, customerId),
          customerService_1.customerService.listFavoriteSongs(customerId),
          customerService_1.customerService.getPerformanceStats(customerId, venueId),
          membershipService_1.membershipService.getActiveMembership(customerId, venueId),
          loyaltyService_1.loyaltyService.getSummary(customerId, venueId),
          referralService_1.referralService.getActivity(customerId, venueId, webOrigin),
          notificationService_1.notificationService.unreadCount(customerId, venueId),
          notificationService_1.notificationService.listForCustomer(customerId, venueId),
          eventService_1.eventService.listUpcoming(venueId, false),
          newSongService_1.newSongService.listNew(tenantId),
          suggestionService_1.suggestionService.listForCustomer(venueId, customerId)
        ]);
        return {
          customer,
          currentRequests,
          favoriteSongs,
          performanceStats,
          membership,
          loyalty,
          referrals,
          unreadNotificationCount,
          recentNotifications: recentNotifications.slice(0, 10),
          upcomingEvents,
          newSongs: newSongs.slice(0, 12),
          mySuggestions
        };
      }
    };
  }
});

