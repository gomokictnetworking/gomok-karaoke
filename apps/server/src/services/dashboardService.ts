import { customerService } from "./customerService";
import { queueService } from "./queueService";
import { membershipService } from "./membershipService";
import { loyaltyService } from "./loyaltyService";
import { referralService } from "./referralService";
import { notificationService } from "./notificationService";
import { eventService } from "./eventService";
import { newSongService } from "./newSongService";
import { suggestionService } from "./suggestionService";

export const dashboardService = {
  /**
   * Everything the signed-in customer's dashboard (2A.2) renders, in one
   * round trip: profile, their live requests at this venue, favorites,
   * performance stats, membership, loyalty, referrals, notifications,
   * upcoming events, new songs and their song suggestions.
   */
  async getDashboard(customerId: string, venueId: string, tenantId: string, webOrigin: string) {
    const [
      customer,
      currentRequests,
      favoriteSongs,
      performanceStats,
      membership,
      loyalty,
      referrals,
      unreadNotificationCount,
      recentNotifications,
      upcomingEvents,
      newSongs,
      mySuggestions,
    ] = await Promise.all([
      customerService.getDTO(customerId),
      queueService.getCurrentRequestsForCustomer(venueId, customerId),
      customerService.listFavoriteSongs(customerId),
      customerService.getPerformanceStats(customerId, venueId),
      membershipService.getActiveMembership(customerId, venueId),
      loyaltyService.getSummary(customerId, venueId),
      referralService.getActivity(customerId, venueId, webOrigin),
      notificationService.unreadCount(customerId, venueId),
      notificationService.listForCustomer(customerId, venueId),
      eventService.listUpcoming(venueId, false),
      newSongService.listNew(tenantId),
      suggestionService.listForCustomer(venueId, customerId),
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
      mySuggestions,
    };
  },
};
