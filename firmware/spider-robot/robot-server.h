#pragma once
// Webserver, der jede Verbindung auf ein RequestBudget begrenzt.

#include <WebServer.h>
#include "request-budget.h"

class BudgetClient : public NetworkClient {
public:
  RequestBudget budget;

  void take(const NetworkClient& accepted) {
    NetworkClient::operator=(accepted);
    budget.begin(millis());
  }

  // Alle Lesewege der Bibliothek enden in diesem Aufruf.
  int read(uint8_t* buffer, size_t size) override {
    if (budget.isUsedUp(millis())) {
      stop();
      return -1;
    }
    const int received = NetworkClient::read(buffer, size);
    if (received > 0) budget.count(received);
    return received;
  }
  using NetworkClient::read;

  uint8_t connected() override {
    if (budget.isSilent(millis()) && available() == 0) stop();
    return NetworkClient::connected();
  }
};

class RobotServer : public WebServer {
public:
  using WebServer::WebServer;

  NetworkClient& client() override { return connection; }
  void allowUpload(size_t bytes) { connection.budget.allow(bytes, 3 * 60 * 1000); }

protected:
  NetworkClient& acceptClient() override {
    connection.take(_server.accept());
    return connection;
  }
  void closeClient() override {
    WebServer::closeClient();
    connection.take(NetworkClient());
  }

private:
  BudgetClient connection;
};
