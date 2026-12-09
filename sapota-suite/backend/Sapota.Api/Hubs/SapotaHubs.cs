using Microsoft.AspNetCore.SignalR;

namespace Sapota.Api.Hubs;

public class SapotaHub : Hub
{
    public async Task JoinChannel(string channelName)
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, channelName);
    }

    public async Task LeaveChannel(string channelName)
    {
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, channelName);
    }
}